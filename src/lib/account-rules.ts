export function canPermanentlyDeleteUser(
  actorId: string,
  targetId: string,
  actorIsAdmin: boolean,
  targetIsAdmin: boolean,
) {
  if (targetIsAdmin) return false;
  if (actorId === targetId) return !actorIsAdmin;
  return actorIsAdmin;
}
