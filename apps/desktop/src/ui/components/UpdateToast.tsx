import { useLocation, useNavigate } from 'react-router-dom';
import { useUpdate } from '../../hooks/update';
import { UpdateFeedback } from './UpdateFeedback';

export function UpdateToast() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { status, toastOpen, setToastOpen } = useUpdate();
  const visible = toastOpen && status !== 'idle';
  if (!visible || pathname === '/about') return null;
  return (
    <aside className="fixed bottom-5 right-4 z-[10002] max-h-[calc(100dvh-96px)] w-[400px] max-w-[calc(100vw-32px)] overflow-y-auto rounded-lg shadow-panel sm:right-6">
      <UpdateFeedback
        compact
        onDismiss={() => setToastOpen(false)}
        onDetails={() => {
          setToastOpen(false);
          void navigate('/about');
        }}
      />
    </aside>
  );
}
export default UpdateToast;
