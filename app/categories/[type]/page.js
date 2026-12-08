import { notFound } from 'next/navigation';
import Workspace from '../../workspace.js';

export default async function CategoryPage({ params }) {
  const { type } = await params;
  if (!['dream', 'objective', 'goal', 'action'].includes(type)) notFound();
  return <Workspace key={type} category={type} />;
}
