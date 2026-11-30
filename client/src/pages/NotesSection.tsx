import { Outlet } from 'react-router-dom';
import { FlowScope } from '@/triggers/FlowScope';

/**
 * Page: the layout route of every `/notes…` route. It decides one thing: `note/*` flows listen
 * while any notes page is mounted. The scope is held HERE and not by each page, because
 * `note/submit_note` navigates from the editor to the list while it is still running: a scope
 * held by the editor page alone would be released by that navigation and abort the flow.
 * Leaving the notes section releases the scope and aborts what is still running.
 */
export default function NotesSection() {
  return (
    <FlowScope prefix="note/">
      <Outlet />
    </FlowScope>
  );
}
