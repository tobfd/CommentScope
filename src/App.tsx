import { useEffect, useState } from 'react'
import { CommentsView } from './features/comments/CommentsView'
import { Onboarding } from './features/onboarding/Onboarding'
import type { Dataset } from './model/dataset'

// No persistence yet (milestone 4): a reload starts over with the onboarding.
function App() {
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const hasData = dataset !== null

  // Block body on purpose: newer browsers return a Promise from scrollTo, which must not
  // become the effect's cleanup.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [hasData])

  return (
    <main className="min-h-dvh">
      {dataset ? (
        <CommentsView dataset={dataset} onReset={() => setDataset(null)} />
      ) : (
        <Onboarding onDone={setDataset} />
      )}
    </main>
  )
}

export default App
