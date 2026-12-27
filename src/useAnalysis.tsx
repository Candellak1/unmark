import { useEffect, useMemo, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import AnalysisWorker from './analysis.worker?worker&inline'
import { execute, type Answer, type Operation, type Task } from './analysis'

function local<K extends Operation>(task: Task<K>) {
  return execute(task as Task) as Answer<K>
}

export const backgroundThreshold = 24000

// Callers memoize their task. Never display a result from a previous input,
// even during the interval between a render and the previous effect's cleanup.
export function useAnalysis<K extends Operation>(task: Task<K> | null, delay = 0): Answer<K> | null {
  const asyncTask = task && task.args[0].length >= backgroundThreshold ? task : null
  const quick = useMemo(() => task && !asyncTask ? local(task) : null, [task, asyncTask])
  const [done, setDone] = useState<{ task: Task<K>, value: Answer<K> } | null>(null)
  useEffect(() => {
    // Pressing Clean after auto-clean may change only the delay.
    // Keep an already completed answer visible in that case.
    if (asyncTask && done?.task === asyncTask) return
    setDone(null)
    if (!asyncTask) return
    const active = asyncTask
    let worker: Worker | undefined
    let ended = false
    function finish(value: Answer<K>) {
      if (ended) return
      ended = true
      worker?.terminate()
      setDone({ task: active, value })
    }
    const timer = window.setTimeout(() => {
      try {
        worker = new AnalysisWorker()
        worker.onmessage = event => finish(event.data)
        worker.onerror = event => {
          event.preventDefault()
          if (!ended) finish(local(asyncTask))
        }
        worker.postMessage(asyncTask)
      } catch {
        // Some offline viewers forbid blob workers. Retain the local editor.
        finish(local(asyncTask))
      }
    }, delay)
    return () => { ended = true; clearTimeout(timer); worker?.terminate() }
  }, [asyncTask, delay])
  return asyncTask ? done?.task === asyncTask ? done.value : null : quick
}

export function Waiting({ children }: { children: string }) {
  return <div className="waiting" role="status"><LoaderCircle className="working"/>{children}</div>
}
