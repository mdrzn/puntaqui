import { getSmartLinkDetail, type SmartLinkDetail } from '@puntaqui/db';
import { getOwnWorkspace, getSession } from './auth';
import { getDb } from './db';

/** Session + ownership gate shared by the QR preview/export routes. */
export async function getOwnedLinkForQr(smartLinkId: string): Promise<{
  link: SmartLinkDetail;
  workspaceId: string;
  actorUserId: string;
  planCode: string;
} | null> {
  const session = await getSession();
  if (session === null) {
    return null;
  }
  const workspace = await getOwnWorkspace(session.user.id);
  const detail = await getSmartLinkDetail(
    { db: getDb(), actorUserId: session.user.id },
    { workspaceId: workspace.id, smartLinkId },
  );
  if (!detail.ok) {
    return null;
  }
  return {
    link: detail.value,
    workspaceId: workspace.id,
    actorUserId: session.user.id,
    planCode: workspace.planCode,
  };
}
