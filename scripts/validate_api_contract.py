#!/usr/bin/env python3
"""API Contract Validator - checks openapi.yaml consistency with the PHP backend.

Validates three directions:
1. Every PHP endpoint (api/*.php with handleApiRequest) is documented in openapi.yaml,
   including its HTTP methods.
2. Every documented path+method in openapi.yaml maps to an existing PHP endpoint
   that actually implements that method.
3. Schema definitions are internally consistent (required fields defined, refs resolve).
"""
import sys, os, re, yaml

ROOT = os.path.join(os.path.dirname(__file__), '..')
READ_ENCODING = 'utf-8'

# PHP files in api/ that are NOT standalone API endpoints
EXCLUDED_API_FILES = {
    'apiRequest.php', 'version.php', 'import.php', 'setpassword.php',
    'totp.php', 'legal-form.php',
}

# Endpoints without handleApiRequest, scanned separately.
SPECIAL_ENDPOINTS = {
    '/api/sse.php': {'GET'},
}

def load_spec():
    with open(os.path.join(ROOT, 'openapi.yaml'), 'r', encoding=READ_ENCODING) as f:
        return yaml.safe_load(f)

def collect_endpoints(spec):
    endpoints = []
    for path, methods in spec.get('paths', {}).items():
        for method, detail in methods.items():
            endpoints.append((method.upper(), path, detail))
    return sorted(endpoints, key=lambda x: (x[1], x[0]))

def collect_implemented_endpoints(api_dir):
    """Scan api/*.php for handleApiRequest endpoints and their HTTP methods."""
    endpoints = {}
    for path, methods in SPECIAL_ENDPOINTS.items():
        endpoints[path] = set(methods)

    for fname in sorted(os.listdir(api_dir)):
        if not fname.endswith('.php') or fname in EXCLUDED_API_FILES:
            continue
        path = '/api/' + fname
        if path in SPECIAL_ENDPOINTS:
            continue
        fpath = os.path.join(api_dir, fname)
        with open(fpath, 'r', encoding=READ_ENCODING) as f:
            content = f.read()
        if 'handleApiRequest(' not in content:
            continue

        guards = set(re.findall(r"\$method\s*!==\s*'([A-Z]+)'", content))
        positives = set(re.findall(r"\$method\s*===\s*'([A-Z]+)'", content))
        if guards:
            methods = guards | positives
        else:
            # Fallthrough handler: GET is implicitly supported when not checked
            methods = positives | {'GET'}
        endpoints[path] = methods
    return endpoints

def get_required_fields(detail):
    rb = detail.get('requestBody')
    if not rb:
        return []
    s = rb.get('content', {}).get('application/json', {}).get('schema', {})
    return s.get('required', [])

def get_response_schemas(detail):
    schemas = set()
    for code in ('200', '201'):
        resp = detail.get('responses', {}).get(code, {})
        content = resp.get('content', {}).get('application/json', {})
        schema = content.get('schema', {})
        if 'allOf' in schema:
            for entry in schema['allOf']:
                ref = entry.get('$ref', '')
                if ref:
                    schemas.add(ref.split('/')[-1])
                data = entry.get('properties', {}).get('data', {})
                items = data.get('items', {})
                iref = items.get('$ref', '')
                if iref:
                    schemas.add(iref.split('/')[-1])
                for o in items.get('oneOf', []):
                    r = o.get('$ref', '')
                    if r:
                        schemas.add(r.split('/')[-1])
        elif '$ref' in schema:
            schemas.add(schema['$ref'].split('/')[-1])
    return schemas

def validate_schemas(spec):
    errors = []
    schemas = spec.get('components', {}).get('schemas', {})
    for name, sdef in schemas.items():
        props = sdef.get('properties', {})
        required = sdef.get('required', [])
        for field in required:
            if field not in props:
                errors.append(f"Schema '{name}': required field '{field}' undefined")
        # Check for dangling $ref
        for pname, pdef in props.items():
            ref = pdef.get('$ref', '')
            if ref:
                target = ref.split('/')[-1]
                if target not in schemas:
                    errors.append(f"Schema '{name}.{pname}': ref '{target}' not found")
    return errors

def validate_endpoints(spec, implemented):
    errors = []
    warnings = []

    documented = {}
    for method, path, _ in collect_endpoints(spec):
        documented.setdefault(path, set()).add(method)

    # 1. Implemented PHP endpoints must be documented
    for path in sorted(implemented):
        if path not in documented:
            errors.append(f"Endpoints: '{path}' bestaat in PHP maar ontbreekt in openapi.yaml")

    # 2. Documented paths must exist in PHP
    for path in sorted(documented):
        if path not in implemented:
            errors.append(f"Endpoints: '{path}' staat in openapi.yaml maar er is geen PHP endpoint")
            continue

    # 3. Method coverage (both directions)
    for path in sorted(set(documented) | set(implemented)):
        impl = implemented.get(path, set())
        doc = documented.get(path, set())
        missing_in_spec = sorted(impl - doc)
        missing_in_php = sorted(doc - impl)
        if missing_in_spec:
            errors.append(
                f"Endpoints: {path} implementeert {', '.join(missing_in_spec)} "
                f"in PHP maar dit staat niet in openapi.yaml"
            )
        if missing_in_php:
            errors.append(
                f"Endpoints: {path} documenteert {', '.join(missing_in_php)} "
                f"in openapi.yaml maar dit wordt niet geimplementeerd in PHP"
            )

    return errors, warnings

def find_frontend_references(documented_paths, frontend_dirs):
    """Return which documented paths are referenced by frontend source files."""
    referenced = set()
    for d in frontend_dirs:
        dirpath = os.path.join(ROOT, d)
        if not os.path.isdir(dirpath):
            continue
        for root, _, files in os.walk(dirpath):
            for fname in files:
                if not fname.endswith(('.js', '.ts')):
                    continue
                fpath = os.path.join(root, fname)
                with open(fpath, 'r', encoding=READ_ENCODING) as f:
                    content = f.read()
                found = set(p for p in documented_paths if p.replace('/', '\\/') in content or p in content)
                if found:
                    referenced.update(found)
    return referenced

def main():
    spec = load_spec()
    api_dir = os.path.join(ROOT, 'api')
    implemented = collect_implemented_endpoints(api_dir)
    errors = []
    warnings = []

    # 1. Schema consistency
    errors.extend(validate_schemas(spec))

    # 2. Endpoint / method coverage (bidirectional)
    ep_errors, ep_warnings = validate_endpoints(spec, implemented)
    errors.extend(ep_errors)
    warnings.extend(ep_warnings)

    endpoints = collect_endpoints(spec)
    all_paths = set()
    for method, path, _ in endpoints:
        all_paths.add(path)

    # 3. Frontend references (informational)
    frontend_dirs = ['assets']
    referenced = find_frontend_references(all_paths, frontend_dirs)
    unreferenced = sorted(all_paths - referenced)
    if unreferenced:
        warnings.append(
            "Endpoints niet gerefereerd door de frontend: "
            + ", ".join(unreferenced)
        )

    # 4. Print report
    print(f"OpenAPI Contract Validation")
    print(f"{'='*50}")
    print(f"Total endpoints: {len(endpoints)}")
    print(f"PHP endpoints (incl. sse): {len(implemented)}")
    print(f"Frontend files referencing API paths: {len(referenced)}/{len(all_paths)}")

    print(f"\nEndpoints:")
    for method, path, detail in endpoints:
        req = get_required_fields(detail)
        resp_schemas = get_response_schemas(detail)
        req_str = f"req={req}" if req else ""
        resp_str = f"resp={resp_schemas}" if resp_schemas else ""
        tag = ""
        if req or resp_schemas:
            tag = f"  # {req_str} {resp_str}"
        print(f"  {method:6s} {path:35s}{tag}")

    if errors:
        print(f"\nErrors ({len(errors)}):")
        for e in errors:
            print(f"  [ERR] {e}")

    if warnings:
        print(f"\nWarnings ({len(warnings)}):")
        for w in warnings:
            print(f"  [WARN] {w}")

    print(f"\n{'='*50}")
    status = "PASS" if not errors else "FAIL"
    print(f"Result: {status}")
    return 1 if errors else 0

if __name__ == '__main__':
    sys.exit(main())
