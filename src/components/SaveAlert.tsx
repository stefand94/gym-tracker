import { downloadJson } from '../lib/download';
import { rescueCopy } from '../state/persist';
import { useStore, type SaveNotice } from '../state/store';

function textFor(n: SaveNotice): string {
  switch (n.kind) {
    case 'restored':
      return `The data saved on this phone was damaged, so the app went back to the copy from ${new Date(n.at).toLocaleString()}. Check your latest workout.`;
    case 'partial':
      return `${n.lost === 1 ? "1 saved entry couldn't be read and was" : `${n.lost} saved entries couldn't be read and were`} left out. The original is kept on this phone.`;
    case 'lost':
      return 'The data saved on this phone was damaged and there was no copy to go back to. Connect GitHub in Settings to get synced workouts back.';
    case 'full':
      return "Your last change couldn't be saved: the storage on this phone is full. Keep the app open until it has synced.";
  }
}

/** Home's warning when the save on this phone was damaged or can't be written. */
export function SaveAlert() {
  const { state, dispatch } = useStore();
  const notice = state.saveNotice;
  if (!notice) return null;
  return (
    <div className="sync-alert warn" role="alert">
      <span className="grow">{textFor(notice)}</span>
      {notice.kind !== 'full' && (
        <>
          <button className="sync-alert-fix" onClick={() => downloadJson('gym-tracker-rescue', rescueCopy())}>
            Save copy
          </button>
          <button className="sync-alert-fix" onClick={() => dispatch({ type: 'saveNotice' })}>
            OK
          </button>
        </>
      )}
    </div>
  );
}
