import { useState } from 'react';
import { applyUpdate, useUpdateReady } from '../state/useAppUpdate';

/** Home's "new version" line. Nothing reloads by itself: a workout, a typed note or a Claude call may be under way. */
export function UpdateAlert() {
  const ready = useUpdateReady();
  const [going, setGoing] = useState(false);
  if (!ready) return null;
  return (
    <div className="sync-alert" role="status">
      <span className="grow">A new version is ready.</span>
      <button
        className="sync-alert-fix"
        disabled={going}
        onClick={() => {
          setGoing(true);
          applyUpdate();
        }}
      >
        {going ? 'Updating…' : 'Update'}
      </button>
    </div>
  );
}
