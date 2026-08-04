'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ThemeToggle } from '@/components/site/ThemeToggle'

export type AdminNavKey =
  | 'overview'
  | 'projects'
  | 'services'
  | 'skills'
  | 'certificates'
  | 'experience'
  | 'education'
  | 'about'
  | 'messages'
  | 'tour'
  | 'savings'
  | 'settings'

interface NavItem {
  key: AdminNavKey
  label: string
  icon: string
  href: string
  badgeKey?: 'projects' | 'skills' | 'certificates' | 'messages'
}

const HOME: NavItem[] = [
  { key: 'overview', label: 'Overview', icon: '◎', href: '/admin/dashboard' },
]

const CONTENT: NavItem[] = [
  { key: 'projects',      label: 'Projects',      icon: '▤', href: '/admin/projects',     badgeKey: 'projects' },
  { key: 'services',      label: 'Services',       icon: '◈', href: '/admin/services' },
  { key: 'skills',        label: 'Skills',         icon: '⬡', href: '/admin/skills',       badgeKey: 'skills' },
  { key: 'certificates',  label: 'Certificates',   icon: '✦', href: '/admin/certificates', badgeKey: 'certificates' },
  { key: 'experience',    label: 'Experience',     icon: '≡', href: '/admin/experience' },
  { key: 'education',     label: 'Education',      icon: '⚑', href: '/admin/education' },
  { key: 'about',         label: 'About & Hero',   icon: '✎', href: '/admin/about' },
]

const INBOX: NavItem[] = [
  { key: 'messages', label: 'Messages', icon: '✉', href: '/admin/messages', badgeKey: 'messages' },
]

const PERSONAL: NavItem[] = [
  { key: 'tour',    label: 'Tour',    icon: '✈', href: '/admin/tour' },
  { key: 'savings', label: 'Savings', icon: '৳', href: '/admin/savings' },
]

const SYSTEM: NavItem[] = [
  { key: 'settings', label: 'Settings', icon: '⚙', href: '/admin/settings' },
]

export interface AdminBadges {
  projects?: number
  skills?: number
  certificates?: number
  messages?: number
}

interface AdminShellProps {
  active: AdminNavKey
  title: string
  subtitle?: string
  actions?: ReactNode
  badges?: AdminBadges
  children: ReactNode
}

export function AdminShell({ active, title, subtitle, actions, badges = {}, children }: AdminShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const router = useRouter()

  const handleLogout = async () => {
    // The session lives in an httpOnly cookie, so only the server can end it.
    // Clearing client state alone would leave the session valid for its full
    // 8-hour life — the next visit to /admin would walk straight back in.
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // Network failure still clears local state and returns to the login page;
      // the cookie will lapse on its own.
    }
    localStorage.removeItem('adminUser')
    router.replace('/admin/login')
    router.refresh()
  }

  const renderItem = (item: NavItem) => {
    const badge = item.badgeKey ? badges[item.badgeKey] : undefined
    return (
      <Link
        key={item.key}
        href={item.href}
        className={`adm-link ${item.key === active ? 'active' : ''}`}
        onClick={() => setMenuOpen(false)}
      >
        <span className="adm-ic" aria-hidden>{item.icon}</span>
        <span>{item.label}</span>
        {badge ? <span className="adm-badge">{badge}</span> : null}
      </Link>
    )
  }

  return (
    <div className={`adm-app ${menuOpen ? 'adm-open' : ''}`}>
      {menuOpen ? <div className="adm-scrim" onClick={() => setMenuOpen(false)} /> : null}

      <aside className="adm-aside">
        <Link href="/admin/dashboard" className="adm-brand">
          MURSHED<span>.</span>ADMIN
        </Link>

        {HOME.map(renderItem)}

        <div className="adm-nav-group">Content</div>
        {CONTENT.map(renderItem)}

        <div className="adm-nav-group">Inbox</div>
        {INBOX.map(renderItem)}

        <div className="adm-nav-group">Personal</div>
        {PERSONAL.map(renderItem)}

        <div className="adm-nav-group">System</div>
        {SYSTEM.map(renderItem)}

        <div className="adm-side-foot">
          <div className="adm-avatar">MA</div>
          <div style={{ flex: 1 }}>
            Murshed Al Main
            <br />
            <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>Admin</span>
          </div>
          <button
            className="adm-link"
            style={{ width: 'auto', padding: '6px 8px', marginBottom: 0 }}
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
          >
            ⏻
          </button>
        </div>
      </aside>

      <main className="adm-main">
        <div className="adm-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <button
              className="adm-btn adm-menu-btn"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              style={{ padding: '8px 12px' }}
            >
              ☰
            </button>
            <div style={{ minWidth: 0 }}>
              <h1 className="adm-h1">{title}</h1>
              {subtitle ? <div className="adm-sub">{subtitle}</div> : null}
            </div>
          </div>
          <div className="adm-top-actions" style={{ alignItems: 'center' }}>
            <ThemeToggle />
            {actions}
          </div>
        </div>

        {children}
      </main>
    </div>
  )
}
