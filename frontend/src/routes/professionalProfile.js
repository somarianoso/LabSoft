export function professionalProfilePath(id) {
  return "/profissionais/" + encodeURIComponent(id);
}

export function professionalIdFromPath(path) {
  return /^\/profissionais\/([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\/?$/i.exec(path)?.[1] || null;
}
