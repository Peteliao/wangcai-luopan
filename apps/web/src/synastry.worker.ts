import { handleSynastryWorkerRequest, type SynastryWorkerRequest } from '../../../packages/core-synastry/src/worker';

interface WorkerScope {
  postMessage: (message: unknown) => void;
  onmessage: ((event: { data: SynastryWorkerRequest }) => void) | null;
}

const scope = self as unknown as WorkerScope;
scope.onmessage = (event) => {
  const response = handleSynastryWorkerRequest(event.data);
  scope.postMessage(response);
};
