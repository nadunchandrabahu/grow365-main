import ts from 'typescript';

/**
 * Task 6.3: a static check that every raw React Native control in the app has a `testID` and an
 * accessibility label (app-code rules: "Every pressable element has a testID and an
 * accessibilityLabel"). The app's own `Button` requires both through its props, so only the
 * React Native primitives are scanned here.
 *
 * An element hidden from screen readers on purpose is fine without a label: one marked
 * `accessible={false}`, or inside a parent marked `importantForAccessibility="no-hide-descendants"`
 * (e.g. a Switch drawn inside a labelled row, or a dialog's scrim).
 */
export const CONTROLS = new Set([
  'Pressable',
  'TouchableOpacity',
  'TouchableHighlight',
  'TouchableWithoutFeedback',
  'TextInput',
  'Switch',
]);

export type A11yProblem = { line: number; element: string; missing: ('testID' | 'label')[] };

type Attrs = ts.JsxAttributes;

function attr(attrs: Attrs, name: string): ts.JsxAttribute | undefined {
  return attrs.properties.find(
    (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name,
  );
}

function attrText(attrs: Attrs, name: string): string | undefined {
  const a = attr(attrs, name);
  if (!a?.initializer) return a ? 'true' : undefined;
  if (ts.isStringLiteral(a.initializer)) return a.initializer.text;
  return a.initializer.getText().replace(/^\{|\}$/g, '');
}

function opening(node: ts.Node): ts.JsxOpeningLikeElement | undefined {
  if (ts.isJsxSelfClosingElement(node)) return node;
  if (ts.isJsxElement(node)) return node.openingElement;
  return undefined;
}

/** Problems in one .tsx source, in source order. */
export function findA11yProblems(source: string, fileName = 'file.tsx'): A11yProblem[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const problems: A11yProblem[] = [];
  const visit = (node: ts.Node, hidden: boolean) => {
    const el = opening(node);
    let hideBelow = hidden;
    if (el) {
      const name = el.tagName.getText(sf);
      const attrs = el.attributes;
      if (attrText(attrs, 'importantForAccessibility') === 'no-hide-descendants') hideBelow = true;
      if (CONTROLS.has(name)) {
        const missing: A11yProblem['missing'] = [];
        if (!attr(attrs, 'testID')) missing.push('testID');
        const labelled =
          attr(attrs, 'accessibilityLabel') !== undefined ||
          attr(attrs, 'aria-label') !== undefined;
        const silenced = hidden || attrText(attrs, 'accessible') === 'false';
        if (!labelled && !silenced) missing.push('label');
        if (missing.length > 0) {
          const line = sf.getLineAndCharacterOfPosition(el.getStart(sf)).line + 1;
          problems.push({ line, element: name, missing });
        }
      }
    }
    ts.forEachChild(node, (child) => visit(child, hideBelow));
  };
  visit(sf, false);
  return problems;
}
