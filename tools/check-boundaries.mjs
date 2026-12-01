import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory())
      return ['dist', 'node_modules', 'tests'].includes(entry.name) ? [] : files(path);
    return /\.(?:ts|js|mjs|vue)$/.test(entry.name) ? [path] : [];
  });
}

/** Check actual import ASTs as well as declared package edges; type imports count. */
export function checkBoundaries(directory) {
  const root = resolve(directory);
  const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  const packages = manifest.workspaces.map((path) => {
    const folder = resolve(root, path);
    return { ...JSON.parse(readFileSync(resolve(folder, 'package.json'), 'utf8')), folder };
  });
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const errors = [];
  const dependencies = (pkg) => Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies });
  const error = (pkg, text) => errors.push(`${pkg.name}: ${text}`);
  const ownerOf = (path) =>
    packages
      .filter((pkg) => path.startsWith(pkg.folder + sep))
      .sort((a, b) => b.folder.length - a.folder.length)[0];
  for (const pkg of packages) {
    if (!Number.isInteger(pkg.gxLayer)) error(pkg, 'Missing gxLayer');
    for (const name of dependencies(pkg)) {
      const target = byName.get(name);
      if (target && target.gxLayer > pkg.gxLayer) error(pkg, `Upward dependency on ${name}`);
    }
    for (const file of files(resolve(pkg.folder, 'src'))) {
      let source = readFileSync(file, 'utf8');
      if (file.endsWith('.vue'))
        source = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
          .map((m) => m[1])
          .join('\n');
      const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
      const checkImport = (specifier) => {
        if (specifier.startsWith('.')) {
          const target = ownerOf(resolve(dirname(file), specifier));
          if (target && target !== pkg) error(pkg, `Cross-package relative import ${specifier}`);
          return;
        }
        const target = packages.find(
          (p) => specifier === p.name || specifier.startsWith(p.name + '/'),
        );
        const name =
          target?.name ??
          (specifier.startsWith('@')
            ? specifier.split('/').slice(0, 2).join('/')
            : specifier.split('/')[0]);
        if (
          target !== pkg &&
          !Object.hasOwn(pkg.dependencies ?? {}, name) &&
          !Object.hasOwn(pkg.peerDependencies ?? {}, name)
        )
          error(pkg, `Undeclared dependency ${name} in ${relative(root, file)}`);
        if (target) {
          if (target.gxLayer > pkg.gxLayer) error(pkg, `Upward import of ${specifier}`);
          const entry = specifier === target.name ? '.' : '.' + specifier.slice(target.name.length);
          if (
            typeof target.exports === 'string'
              ? entry !== '.'
              : !Object.hasOwn(target.exports ?? {}, entry)
          )
            error(pkg, `Import is not a public entry: ${specifier}`);
        }
        if (
          pkg.gxLayer < 5 &&
          /^(vue$|@vue\/|react$|react-dom$|svelte$|@angular\/)/.test(specifier)
        )
          error(pkg, 'Framework dependency below the UI layer');
      };
      const visit = (node) => {
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        )
          checkImport(node.moduleSpecifier.text);
        if (
          ts.isCallExpression(node) &&
          (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            (ts.isIdentifier(node.expression) && node.expression.text === 'require')) &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0])
        )
          checkImport(node.arguments[0].text);
        if (
          ts.isImportTypeNode(node) &&
          ts.isLiteralTypeNode(node.argument) &&
          ts.isStringLiteral(node.argument.literal)
        )
          checkImport(node.argument.literal.text);
        if (
          pkg.gxLayer < 5 &&
          pkg.name !== '@gx-gaming/hid' &&
          ts.isIdentifier(node) &&
          ['window', 'document', 'navigator'].includes(node.text) &&
          !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)
        )
          error(pkg, `Browser global ${node.text} below the transport adapter`);
        if (
          pkg.gxLayer === 5 &&
          ts.isPropertyAccessExpression(node) &&
          node.name.text === 'hid' &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === 'navigator'
        )
          error(pkg, 'UI cannot access navigator.hid');
        ts.forEachChild(node, visit);
      };
      visit(ast);
    }
  }
  const visited = new Set();
  const active = new Set();
  const walk = (name, path = []) => {
    if (active.has(name)) {
      errors.push(`Dependency cycle: ${[...path, name].join(' -> ')}`);
      return;
    }
    if (visited.has(name)) return;
    visited.add(name);
    active.add(name);
    for (const dependency of dependencies(byName.get(name)))
      if (byName.has(dependency)) walk(dependency, [...path, name]);
    active.delete(name);
  };
  for (const pkg of packages) walk(pkg.name);
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = checkBoundaries(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else console.log('Workspace layers, declared dependencies and public entries: OK');
}
