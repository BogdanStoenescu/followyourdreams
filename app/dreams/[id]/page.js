import Workspace from '../../workspace.js';

export default async function DreamPage({ params }) {
  const { id } = await params;
  return <Workspace initialDreamId={id} />;
}
