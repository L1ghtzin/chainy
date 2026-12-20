// Coordena escritas concorrentes por arquivo.
// A versão invalida uma operação antiga quando uma alteração mais nova é
// iniciada; a fila serializa as operações que ainda são válidas.

const writeVersions = new Map();
const writeQueues = new Map();

export const beginWrite = (filePath) => {
  const version = (writeVersions.get(filePath) || 0) + 1;
  writeVersions.set(filePath, version);
  return version;
};

export const isCurrentWrite = (filePath, version) => writeVersions.get(filePath) === version;

export const enqueueWrite = (filePath, operation) => {
  const previous = writeQueues.get(filePath) || Promise.resolve();
  const next = previous.then(operation, operation);
  writeQueues.set(filePath, next);

  const cleanup = () => {
    if (writeQueues.get(filePath) === next) writeQueues.delete(filePath);
  };
  next.then(cleanup, cleanup);

  return next;
};
