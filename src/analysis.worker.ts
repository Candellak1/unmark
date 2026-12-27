import { execute, type Task } from './analysis.ts'

self.onmessage = ({ data }: MessageEvent<Task>) => {
  self.postMessage(execute(data))
}
