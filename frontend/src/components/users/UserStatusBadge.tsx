import { Badge, type BadgeTone } from '../ui/Badge'
import { USER_STATUS_LABELS, type UserStatus } from '../../features/users/types'

const STATUS_TONES: Record<UserStatus, BadgeTone> = {
  active: 'success',
  inactive: 'neutral',
  blocked: 'danger',
}

export function UserStatusBadge({ status }: { status: UserStatus }) {
  return <Badge tone={STATUS_TONES[status] ?? 'neutral'}>{USER_STATUS_LABELS[status] ?? status}</Badge>
}
