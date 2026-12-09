export function validWorkEmail(value) {
  const email = String(value || "").trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function summarizeFolderPermissions(permissions) {
  const people = new Map();
  let hasLinks = false;
  for (const permission of permissions || []) {
    if (permission.link) hasLinks = true;
    const identities = [
      permission.grantedToV2 || permission.grantedTo,
      ...(permission.grantedToIdentitiesV2 || permission.grantedToIdentities || []),
    ].filter(Boolean);
    for (const identity of identities) {
      const user = identity.user;
      if (!user) continue;
      const email = String(user.email || user.userPrincipalName || "").trim();
      const name = String(user.displayName || "").trim();
      const id = String(user.id || "").trim();
      const key = (email || id || name).toLowerCase();
      if (!key) continue;
      const writable = permission.roles?.includes("write") || permission.roles?.includes("owner") || false;
      const previous = people.get(key);
      people.set(key, { email, name: name || email || id, writable: writable || Boolean(previous?.writable) });
    }
  }
  return { people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "zh-CN")), hasLinks };
}
