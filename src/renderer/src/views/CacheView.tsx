import { CategoryView } from '../components/CategoryView'

/** Browser & shell cache cleanup (Edge, Chrome, thumbnails, crash dumps). */
export function CacheView(): JSX.Element {
  return (
    <CategoryView
      title="App Caches"
      subtitle="Browser and Explorer caches. Clearing them only costs the next reload."
      cacheKey="caches"
      load={() => window.api.scanCaches()}
    />
  )
}
