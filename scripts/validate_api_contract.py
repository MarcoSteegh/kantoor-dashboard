#!/usr/bin/env python3
"""API Contract Validator - checks openapi.yaml consistency with frontend types."""
import sys, os, yaml

ROOT = os.path.join(os.path.dirname(__file__), '..')
READ_ENCODING = 'utf-8'

def load_spec():
    with open(os.path.join(ROOT, 'openapi.yaml'), 'r', encoding=READ_ENCODING) as f:
        return yaml.safe_load(f)

def collect_endpoints(spec):
    endpoints = []
    for path, methods in spec.get('paths', {}).items():
        for method, detail in methods.items():
            endpoints.append((method.upper(), path, detail))
    return sorted(endpoints, key=lambda x: (x[1], x[0]))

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
    warnings = []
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
    return errors, warnings

def main():
    spec = load_spec()
    spec_errors = []

    # 1. Validate schemas
    errors, warnings = validate_schemas(spec)
    spec_errors.extend(errors)

    # 2. List all endpoints
    endpoints = collect_endpoints(spec)
    all_paths = set()
    for method, path, _ in endpoints:
        all_paths.add(path)

    # 3. Check frontend files reference these paths
    frontend_dirs = ['assets']
    frontend_paths = set()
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
                # Look for path references like /api/...
                found = set(p for p in all_paths if p.replace('/', '\\/') in content or p in content)
                if found:
                    frontend_paths.update(found)

    # 4. Print report
    print(f"OpenAPI Contract Validation")
    print(f"{'='*50}")
    print(f"Total endpoints: {len(endpoints)}")
    print(f"Frontend files referencing API paths: {len(frontend_paths)}/{len(all_paths)}")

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

    if spec_errors:
        print(f"\nSchema errors ({len(spec_errors)}):")
        for e in spec_errors:
            print(f"  [ERR] {e}")

    if warnings:
        print(f"\nWarnings ({len(warnings)}):")
        for w in warnings:
            print(f"  [WARN] {w}")

    print(f"\n{'='*50}")
    status = "PASS" if not spec_errors else "FAIL"
    print(f"Result: {status}")
    return 1 if spec_errors else 0

if __name__ == '__main__':
    sys.exit(main())
