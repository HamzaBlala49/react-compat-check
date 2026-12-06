const TYPE_DEFINITION_PACKAGES = new Set(['@types/react', '@types/react-dom']);

/**
 * @types/react and @types/react-dom do not declare React as a peer dependency.
 * They are checked separately against the target React major.
 */
export function isTypeDefinitionPackage(packageName: string): boolean {
  return TYPE_DEFINITION_PACKAGES.has(packageName);
}
