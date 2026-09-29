import { Link } from 'react-router-dom';

function hash(s = '') {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const initials = (name = '?') =>
  name
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';

// Quiet by default: a soft tint from the person's name, initials in ink.
export default function Avatar({ user, size = 36, link = false }) {
  if (!user) return null;
  const hue = hash(user.username) % 360;
  const face = user.avatar ? (
    <img className="avatar-img" src={user.avatar} alt="" style={{ width: size, height: size }} />
  ) : (
    <span className="avatar-initials" style={{ width: size, height: size, fontSize: size * 0.36, '--hue': hue }} aria-hidden>
      {initials(user.business_name || user.name)}
    </span>
  );
  return link ? (
    <Link to={`/u/${user.username}`} className="avatar" aria-label={user.name}>
      {face}
    </Link>
  ) : (
    <span className="avatar">{face}</span>
  );
}

export function Faces({ users = [], size = 20 }) {
  if (!users.length) return null;
  return (
    <span className="faces">
      {users.map((u) => (
        <Avatar key={u.username} user={u} size={size} />
      ))}
    </span>
  );
}
