import { CategoryView } from '../components/CategoryView'

/** Developer package-manager cache cleanup (npm, yarn, pnpm, pip, …). */
export function DevCacheView(): JSX.Element {
  return (
    <CategoryView
      title="Developer Caches"
      subtitle="Package-manager and build-tool caches. Every tool re-downloads on next use."
      cacheKey="devcaches"
      load={() => window.api.scanDevCaches()}
    />
  )
}
