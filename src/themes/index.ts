const themes = import.meta.glob<string>('./*/tokens.css', {
  query: '?inline',
  import: 'default',
  eager: true,
});

/** Token CSS for a theme name from site.config (falls back to default). */
export function getThemeCss(name: string): string {
  return themes[`./${name}/tokens.css`] ?? themes['./default/tokens.css'] ?? '';
}
