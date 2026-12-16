export type Command = {
  name: string;
  do: () => void;
  undo: () => void;
  redo?: () => void;
};

export type HistorySnapshot = {
  canUndo: boolean;
  canRedo: boolean;
  undoDepth: number;
  redoDepth: number;
  lastCommandName: string | null;
};

const DEFAULT_MAX_UNDO_DEPTH = 120;

export function createHistory(
  onChange?: (snapshot: HistorySnapshot) => void,
  options?: { maxDepth?: number }
) {
  const maxDepth = Math.max(20, options?.maxDepth ?? DEFAULT_MAX_UNDO_DEPTH);
  const undoStack: Command[] = [];
  const redoStack: Command[] = [];

  function trimUndoStack() {
    if (undoStack.length > maxDepth) {
      undoStack.splice(0, undoStack.length - maxDepth);
    }
  }

  function snapshot(): HistorySnapshot {
    return {
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      undoDepth: undoStack.length,
      redoDepth: redoStack.length,
      lastCommandName: undoStack.length > 0 ? undoStack[undoStack.length - 1].name : null,
    };
  }

  function emit() {
    onChange?.(snapshot());
  }

  function execute(command: Command) {
    command.do();
    undoStack.push(command);
    trimUndoStack();
    redoStack.length = 0;
    emit();
  }

  function recordExecuted(command: Command) {
    undoStack.push(command);
    trimUndoStack();
    redoStack.length = 0;
    emit();
  }

  function undo() {
    const command = undoStack.pop();
    if (!command) return;
    command.undo();
    redoStack.push(command);
    emit();
  }

  function redo() {
    const command = redoStack.pop();
    if (!command) return;
    (command.redo ?? command.do)();
    undoStack.push(command);
    emit();
  }

  function clear() {
    if (!undoStack.length && !redoStack.length) return;
    undoStack.length = 0;
    redoStack.length = 0;
    emit();
  }

  return {
    execute,
    recordExecuted,
    undo,
    redo,
    clear,
    snapshot,
  };
}
