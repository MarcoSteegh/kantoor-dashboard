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

# An endpoint may be split across support modules (e.g. wwft.php ->
# wwft-routes.php, wwft-services.php, wwft-persistence.php, wwft-constants.php).
# Such modules are not endpoints themselves, but implement part of the parent
# endpoint's contract; their HTTP methods and action enums are attributed to it.
SUPPORT_MODULE_SUFFIXES = ('-routes', '-services', '-persistence', '-constants')


def _support_target(fname):
    """Return the parent endpoint filename for a support module, or None."""
    base = fname[:-4] if fname.endswith('.php') else fname
    for suffix in SUPPORT_MODULE_SUFFIXES:
        if base.endswith(suffix):
            return base[:-len(suffix)] + '.php'
    return None


def _endpoint_exists(api_dir, target):
    """True only if `target` really is a handleApiRequest-endpoint.

    Guards against a support module attributing methods/actions to a parent
    that does not exist or is itself not an endpoint (phantom endpoint).
    """
    fpath = os.path.join(api_dir, target)
    if not os.path.isfile(fpath):
        return False
    with open(fpath, 'r', encoding=READ_ENCODING) as f:
        return 'handleApiRequest(' in f.read()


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

        guards = set(re.findall(r"\$method\s*!==\s*'([A-Z]+)'", content))
        positives = set(re.findall(r"\$method\s*===\s*'([A-Z]+)'", content))

        target = _support_target(fname)
        if target:
            # Support module: attribute explicit methods to the parent endpoint,
            # but only when that parent really is an endpoint.
            if _endpoint_exists(api_dir, target):
                endpoints.setdefault('/api/' + target, set()).update(guards | positives)
            continue

        if 'handleApiRequest(' not in content:
            continue

        if guards:
            methods = guards | positives
        else:
            # Fallthrough handler: GET is implicitly supported when not checked
            methods = positives | {'GET'}
        endpoints.setdefault(path, set()).update(methods)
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

METHOD_BLOCK_RE = re.compile(r"\$method\s*===\s*'([A-Z]+)'")
METHOD_GUARD_RE = re.compile(r"\$method\s*!==\s*'([A-Z]+)'")
PLAIN_ACTION_RE = re.compile(r"\$action\s*===?\s*'([a-z0-9_]+)'")
ARRAY_ACTION_RE = re.compile(
    r"\$(?:body|query)\s*\[\s*['\"]action['\"]\s*\]\s*===?\s*'([a-z0-9_]+)'"
)
ACTION_IN_ARRAY_RE = re.compile(r"in_array\(\s*\$action\s*,\s*\[(.*?)\]", re.S)
QUOTED_RE = re.compile(r"['\"]([a-z0-9_]+)['\"]")


def _blank_strings_and_comments(line, in_block_comment):
    """Blank out string bodies and comments so brace counting is reliable.

    Returns (code, still_in_block_comment). Offsets are preserved 1:1 so a match
    found in the original line can be located in the blanked line: a position that
    became whitespace in `code` means the match sat inside a string or comment.
    """
    out = []
    i, n = 0, len(line)
    while i < n:
        if in_block_comment:
            if line.startswith('*/', i):
                in_block_comment = False
                out.append('  ')
                i += 2
            else:
                out.append(' ')
                i += 1
            continue
        if line.startswith('//', i) or line[i] == '#':
            out.append(' ' * (n - i))
            break
        if line.startswith('/*', i):
            in_block_comment = True
            out.append('  ')
            i += 2
            continue
        if line[i] in ('"', "'"):
            quote = line[i]
            out.append(' ')
            i += 1
            while i < n:
                if line[i] == '\\':
                    out.append('  ')
                    i += 2
                    continue
                if line[i] == quote:
                    out.append(' ')
                    i += 1
                    break
                out.append(' ')
                i += 1
            continue
        out.append(line[i])
        i += 1
    return ''.join(out), in_block_comment


def _method_block_spans(raw_lines, stripped, depths):
    """Locate `if ($method === 'X') { ... }` blocks as (method, first, last) line spans."""
    spans = []
    for i, line in enumerate(raw_lines):
        m = METHOD_BLOCK_RE.search(line)
        if not m:
            continue
        if stripped[i][m.start()] == ' ':      # method check sat in a string/comment
            continue
        base = depths[i]
        # The closing brace is the first line where depth returns to `base`.
        end = len(stripped) - 1
        for j in range(i + 1, len(depths)):
            if depths[j] <= base:
                end = j - 1
                break
        spans.append((m.group(1), i, end))
    return spans


def extract_actions_per_method(raw_lines):
    """Map HTTP method -> set of `action` values that method actually dispatches on.

    Method scoping matters: wwft.php implements 14 GET actions and 9 POST actions in
    the same file, so a file-wide union reports every action as missing on every method.
    """
    stripped = []
    in_block = False
    for line in raw_lines:
        code, in_block = _blank_strings_and_comments(line, in_block)
        stripped.append(code)

    depths = []
    depth = 0
    for code in stripped:
        depths.append(depth)
        depth += code.count('{') - code.count('}')

    spans = _method_block_spans(raw_lines, stripped, depths)

    # Files that reject other methods up front (`if ($method !== 'POST') return ...;`)
    # have no per-method blocks; everything outside a block belongs to that method.
    fallback = None
    for i, line in enumerate(raw_lines):
        m = METHOD_GUARD_RE.search(line)
        if m and 'return' in line and stripped[i][m.start()] != ' ':
            fallback = m.group(1)
            break

    result = {}
    for i, line in enumerate(raw_lines):
        code = stripped[i]
        owner = None
        for method, start, end in spans:
            if start <= i <= end and (owner is None or start > owner[1]):
                owner = (start, method)
        method = owner[1] if owner else fallback
        if method is None:
            continue

        found = result.setdefault(method, set())
        for regex in (PLAIN_ACTION_RE, ARRAY_ACTION_RE):
            for m in regex.finditer(line):
                if code[m.start()] == ' ':      # sat inside a string or comment
                    continue
                found.add(m.group(1))
        for m in ACTION_IN_ARRAY_RE.finditer(line):
            if code[m.start()] == ' ':
                continue
            found.update(QUOTED_RE.findall(m.group(1)))

    return {k: v for k, v in result.items() if v}


def collect_php_actions(api_dir):
    """Map (path, method) -> set of `action` values the PHP source dispatches on.

    Dispatcher-style endpoints (wwft.php, templates.php, planning.php, ...) route on
    an `action` query/body parameter. Those enums drift easily and are invisible to a
    path/method-only check, so they are compared per HTTP method.
    """
    found = {}
    for fname in sorted(os.listdir(api_dir)):
        if not fname.endswith('.php'):
            continue
        target = _support_target(fname)
        if target and not _endpoint_exists(api_dir, target):
            continue
        path = '/api/' + (target or fname)
        with open(os.path.join(api_dir, fname), 'r', encoding=READ_ENCODING) as f:
            raw_lines = f.read().splitlines()
        for method, actions in extract_actions_per_method(raw_lines).items():
            found.setdefault(path, {}).setdefault(method, set()).update(actions)
    return found


def _resolve_schema(spec, schema, depth=0):
    """Resolve a local `$ref` (one level is enough for `action` lookups)."""
    if depth > 4 or not isinstance(schema, dict):
        return schema or {}
    ref = schema.get('$ref')
    if not ref or not ref.startswith('#/'):
        return schema
    node = spec
    for part in ref[2:].split('/'):
        node = (node or {}).get(part) if isinstance(node, dict) else None
    return _resolve_schema(spec, node or {}, depth + 1)


def _action_enums_in_schema(spec, schema, depth=0, self_enum=False):
    """Collect `action` enum values from a schema, descending into composition keywords.

    Two shapes occur and both must be handled:
      * query parameter: `schema: {type: string, enum: [...]}` -> the enum is the
        schema itself, hence `self_enum`;
      * request body: `properties: {action: {enum: [...]}}`, possibly nested in a
        `oneOf` branch (task-templates.php `clone_year`) or behind a `$ref`.
    A top-level `enum` on a request body describes the whole body, not `action`,
    so `self_enum` is only used for the parameter case.
    """
    if depth > 6 or not isinstance(schema, dict):
        return set()
    schema = _resolve_schema(spec, schema, depth)
    found = set()

    if self_enum and schema.get('enum'):
        found |= set(schema['enum'])

    enum = ((schema.get('properties') or {}).get('action') or {}).get('enum')
    if enum:
        found |= set(enum)

    for keyword in ('oneOf', 'allOf', 'anyOf'):
        for branch in schema.get(keyword) or []:
            found |= _action_enums_in_schema(spec, branch, depth + 1, self_enum)

    return found


def collect_spec_action_enums(spec):
    """Map (path, method) -> set of documented `action` enum values.

    `collect_endpoints` yields the operation object itself (not the path item),
    so the parameters/requestBody are read directly from `detail`.
    """
    result = {}
    for method, path, detail in collect_endpoints(spec):
        actions = set()
        for p in detail.get('parameters', []) or []:
            if p.get('name') == 'action':
                actions |= _action_enums_in_schema(spec, p.get('schema') or {}, self_enum=True)
        body = (detail.get('requestBody') or {}).get('content', {}) or {}
        for media in body.values():
            actions |= _action_enums_in_schema(spec, media.get('schema') or {})
        if actions:
            result[(path, method.upper())] = actions
    return result

def validate_actions(spec, api_dir):
    """Bidirectional check of documented `action` enums against the PHP source.

    Compared per HTTP method: a single file can dispatch on a different action set
    for GET than for POST, so a file-wide union is not a meaningful comparison.
    Both directions are walked over the union of (path, method) pairs, otherwise an
    action that PHP implements for a method the spec does not document at all
    (planning.php's batch_* on POST) would never be checked.
    """
    errors = []
    php = collect_php_actions(api_dir)
    documented = collect_spec_action_enums(spec)

    # php is keyed per path -> {method: actions}; flatten to (path, method).
    php_flat = {
        (path, method): actions
        for path, methods in php.items()
        for method, actions in methods.items()
    }

    for (path, method) in sorted(set(documented) | set(php_flat)):
        spec_actions = documented.get((path, method), set())
        php_actions = php_flat.get((path, method), set())
        if not spec_actions and not php_actions:
            continue

        missing = sorted(php_actions - spec_actions)
        if missing:
            errors.append(
                f"Actions: {method} {path} ondersteunt {', '.join(missing)} "
                f"in PHP maar dit staat niet in de action-enum van openapi.yaml"
            )
        extra = sorted(spec_actions - php_actions)
        if extra:
            errors.append(
                f"Actions: {method} {path} documenteert {', '.join(extra)} "
                f"in openapi.yaml maar dit wordt niet geïmplementeerd in PHP"
            )
    return errors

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

    # 3. `action` enums of dispatcher-endpoints (bidirectional)
    errors.extend(validate_actions(spec, api_dir))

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
