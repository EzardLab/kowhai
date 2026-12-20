interface ImportMeta {
  glob<Module>(pattern: string, options: { readonly eager: true; readonly query?: string; readonly import?: string }): Record<string, Module>;
}
