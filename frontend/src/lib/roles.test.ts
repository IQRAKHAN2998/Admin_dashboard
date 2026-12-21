import { describe, expect, it } from 'vitest'
import { canManageAdmins, canWrite, isAllowed, visibleNavItems } from './roles'

describe('role permissions', () => {
  it('lets admins and super admins write, but not viewers', () => {
    expect(canWrite('super_admin')).toBe(true)
    expect(canWrite('admin')).toBe(true)
    expect(canWrite('viewer')).toBe(false)
    expect(canWrite(undefined)).toBe(false)
  })

  it('lets only super admins manage admin accounts', () => {
    expect(canManageAdmins('super_admin')).toBe(true)
    expect(canManageAdmins('admin')).toBe(false)
    expect(canManageAdmins('viewer')).toBe(false)
  })

  it('checks allowed-role lists and rejects signed-out users', () => {
    expect(isAllowed('viewer', ['super_admin'])).toBe(false)
    expect(isAllowed('super_admin', ['super_admin'])).toBe(true)
    expect(isAllowed('viewer')).toBe(true)
    expect(isAllowed(undefined)).toBe(false)
  })

  it('shows the Admins link only to super admins', () => {
    const labelsFor = (role: 'super_admin' | 'admin' | 'viewer') => visibleNavItems(role).map((item) => item.label)

    expect(labelsFor('super_admin')).toContain('Admins')
    expect(labelsFor('admin')).not.toContain('Admins')
    expect(labelsFor('viewer')).not.toContain('Admins')
    expect(labelsFor('viewer')).toContain('Overview')
    expect(visibleNavItems(undefined)).toEqual([])
  })
})
