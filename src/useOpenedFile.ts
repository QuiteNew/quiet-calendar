import { useEffect, useEffectEvent } from 'react'
import { desktop } from './desktop'

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')

/**
 * Calls `onFile` with a file given to the app from outside: dropped on it
 * or, on the desktop, opened with it. Without this a browser would leave the
 * app to show the dropped file itself.
 */
export function useOpenedFile(onFile: (file: File) => void) {
  const open = useEffectEvent(onFile)

  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      const dropped = e.dataTransfer?.files[0]
      if (dropped) open(dropped)
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  useEffect(() => {
    if (!desktop) return
    const app = desktop
    const take = () => {
      app
        .takeFile()
        .then((given) => {
          if (given) open(new File([given.bytes as BlobPart], given.name))
        })
        .catch(() => {})
    }
    // One may have been given before the page was ready to hear of it.
    take()
    return app.onFile(take)
  }, [])
}
