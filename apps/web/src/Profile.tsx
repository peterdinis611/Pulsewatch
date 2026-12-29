import type { User } from "./types";

export function profileLabel(user: Pick<User, "displayName" | "email">): string {
  const name = user.displayName?.trim();
  return name && name.length > 0 ? name : user.email;
}

export function profileInitials(user: Pick<User, "displayName" | "email">): string {
  const source = profileLabel(user);
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase();
  }
  return source.slice(0, 1).toUpperCase();
}

export function ProfileChip({ user, company }: { user: User; company: string }) {
  return (
    <div className="profile-chip">
      <div className="avatar" aria-hidden="true">
        {profileInitials(user)}
      </div>
      <div className="side-text">
        <strong>{profileLabel(user)}</strong>
        <span>
          {user.role === "ADMIN" ? "Admin" : "Viewer"} · {company}
        </span>
      </div>
    </div>
  );
}
