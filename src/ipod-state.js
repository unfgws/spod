/** Pure navigation state for the generic iPod menu. */
export function createIpodState(rootScreen) {
  return { stack: [{ screen: rootScreen, selectedIndex: 0 }] };
}

export function currentIpodFrame(state) {
  return state.stack[state.stack.length - 1];
}

export function moveIpodSelection(state, amount) {
  const frame = currentIpodFrame(state);
  const count = frame.screen.items?.length ?? 0;
  if (!count || !Number.isFinite(amount) || amount === 0) return state;
  const steps = Math.trunc(amount);
  if (!steps) return state;
  const selectedIndex = ((frame.selectedIndex + steps) % count + count) % count;
  if (selectedIndex === frame.selectedIndex) return state;
  const stack = state.stack.slice();
  stack[stack.length - 1] = { ...frame, selectedIndex };
  return { stack };
}

export function enterIpodSelection(state) {
  const frame = currentIpodFrame(state);
  const item = frame.screen.items?.[frame.selectedIndex];
  if (!item) return state;
  if (item.screen) return { stack: [...state.stack, { screen: item.screen, selectedIndex: 0 }] };
  if (typeof item.detail === 'string') {
    return {
      stack: [...state.stack, {
        screen: {
          id: item.id,
          title: item.label,
          detail: item.detail,
          detailKind: item.detailKind,
          detailTitle: item.detailTitle,
          catalogueTrackId: item.catalogueTrackId,
          docFile: item.docFile,
          isDetail: true,
          items: [],
        },
        selectedIndex: 0,
      }],
    };
  }
  return state;
}

export function canStepIpodDetail(state, direction) {
  const step = Math.sign(direction);
  if (!step) return false;
  const detailFrame = currentIpodFrame(state);
  if (!detailFrame?.screen.isDetail || detailFrame.screen.detailKind !== 'track' || state.stack.length < 2) return false;
  const parentFrame = state.stack[state.stack.length - 2];
  const nextIndex = parentFrame.selectedIndex + step;
  return nextIndex >= 0 && nextIndex < (parentFrame.screen.items?.length ?? 0);
}

export function stepIpodDetail(state, direction) {
  if (!canStepIpodDetail(state, direction)) return state;
  const step = Math.sign(direction);
  const parentIndex = state.stack.length - 2;
  const parentFrame = state.stack[parentIndex];
  const nextParent = {
    ...parentFrame,
    selectedIndex: parentFrame.selectedIndex + step,
  };
  const stack = [...state.stack.slice(0, parentIndex), nextParent];
  return enterIpodSelection({ stack });
}

export function backIpod(state) {
  if (state.stack.length <= 1) return state;
  return { stack: state.stack.slice(0, -1) };
}
