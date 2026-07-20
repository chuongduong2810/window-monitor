import { CategoryView } from '../components/CategoryView'

/** Windows temp-file cleanup. Wraps the single temp category in an array. */
export function TempView(): JSX.Element {
  return (
    <CategoryView
      title="Temp Files"
      subtitle="Transient files left by Windows and your apps — always safe to clear."
      cacheKey="temp"
      load={async () => [await window.api.scanTemp()]}
    />
  )
}
