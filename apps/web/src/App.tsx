import { Shell } from "./app/Shell";
import { useAppRoute } from "./app/useAppRoute";
import { Toast, UpdatePrompt } from "./components/Notifications";
import { ItemDetail, OpenRedirect } from "./features/items/ItemDetail";

export function App() {
  const { path, navigate } = useAppRoute();
  const itemMatch = path.match(/^\/items\/([^/]+)$/);
  const openMatch = path.match(/^\/open\/([^/]+)$/);
  const content = itemMatch
    ? <ItemDetail id={itemMatch[1]!} navigate={navigate}/>
    : openMatch
      ? <OpenRedirect id={openMatch[1]!} navigate={navigate}/>
      : <Shell navigate={navigate}/>;

  return <>
    <UpdatePrompt/>
    {content}
    <Toast/>
  </>;
}
