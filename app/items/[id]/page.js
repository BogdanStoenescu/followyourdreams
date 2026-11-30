import Workspace from '../../workspace.js';

export default async function ItemPage({ params }) {
  const { id } = await params;
  return <Workspace key={id} initialItemId={id} />;
}
