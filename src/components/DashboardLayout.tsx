'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { motion } from 'framer-motion';
import styles from './DashboardLayout.module.css';
import ThemeToggle from './ThemeToggle';

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const pathname = usePathname();
    const { data: session } = useSession();
    const role = (session?.user as any)?.role as string | undefined;

    const mainNavItems = [
        { href: '/dashboard', label: 'Dashboard', icon: '📊' },
        { href: '/sales/new', label: 'New Sale', icon: '➕' },
        { href: '/advance-bookings', label: 'Advance', icon: '📋' },
        { href: '/inventory', label: 'Inventory', icon: '🗄️' },
        { href: '/inventory/receive', label: 'Receive', icon: '📦' },
        { href: '/sales', label: 'Sales', icon: '💰' },
        { href: '/reports', label: 'Reports', icon: '📈' },
        { href: '/profit', label: 'Profit', icon: '💰' },
        { href: '/expenses', label: 'Expenses', icon: '💸' },
        { href: '/advance-salary', label: 'Advance Salary', icon: '💰' },
        { href: '/khata', label: 'Ledgers', icon: '📒' },
        { href: '/used-bikes', label: 'Used Bikes', icon: '🔁' },
        { href: '/id-card-print', label: 'ID Card Print', icon: '🪪' },
    ];

    const workshopNavItems = [
        { href: '/workshop/dashboard', label: 'W. Dashboard', icon: '📊' },
        { href: '/workshop', label: 'Workshop', icon: '🛠️' },
        { href: '/workshop/stock', label: 'W. Stock', icon: '🔩' },
        { href: '/workshop/purchase', label: 'W. Purchase', icon: '🛒' },
        { href: '/workshop/tracker', label: 'W. Cash', icon: '💵' },
        { href: '/workshop/credit', label: 'W. Credit', icon: '💳' },
        { href: '/workshop/claims', label: 'Claims', icon: '🛡️' },
        { href: '/workshop/item-search', label: 'Item Search', icon: '🔍' },
    ];

    const adminNavItems = [
        { href: '/admin/users', label: 'Staff & Access', icon: '👑' },
    ];

    const permissions = (session?.user as any)?.permissions as string[] | undefined;
    const visibleMainNavItems = (role === 'user' && Array.isArray(permissions))
        ? mainNavItems.filter(item => permissions.includes(item.href.split('/')[1]))
        : mainNavItems;

    let navItems;
    if (role === 'workshop') {
        navItems = workshopNavItems;
    } else if (role === 'superadmin') {
        navItems = [...mainNavItems, ...workshopNavItems, ...adminNavItems];
    } else if (role === 'admin') {
        navItems = [...mainNavItems, ...workshopNavItems];
    } else {
        navItems = visibleMainNavItems;
    }

    return (
        <div className={styles.layout}>
            {/* Desktop sidebar */}
            <aside className={styles.sidebar}>
                <div className={styles.logo}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/icon-192.png" alt="" className={styles.logoIcon} />
                    <h1 className={styles.logoText}>Honda DMS</h1>
                </div>

                <nav className={styles.nav}>
                    {navItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={`${styles.navItem} ${pathname === item.href ? styles.navItemActive : ''}`}
                        >
                            <span className={styles.navIcon}>{item.icon}</span>
                            <span className={styles.navLabel}>{item.label}</span>
                        </Link>
                    ))}
                </nav>

                <div className={styles.sidebarFooter}>
                    <ThemeToggle style={{ marginBottom: '0.5rem' }} />
                    <button
                        onClick={() => signOut({ callbackUrl: '/login' })}
                        style={{ width: '100%', padding: '0.5rem', marginBottom: '0.5rem', background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '8px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}
                    >
                        Logout
                    </button>
                    <p className={styles.footerText}>© 2026 Naeem Autos</p>
                </div>
            </aside>

            <main className={styles.main}>
                <div className={styles.content}>
                    {/* Keyed by pathname so every sidebar navigation remounts this wrapper —
                        the whole page (cards, tables, everything inside) fades/slides in fresh,
                        without needing to touch every individual page. */}
                    <motion.div
                        key={pathname}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3, ease: 'easeOut' }}
                    >
                        {children}
                    </motion.div>
                </div>
            </main>

            {/* Mobile bottom navigation */}
            <nav className={styles.bottomNav}>
                {navItems.map((item) => (
                    <Link
                        key={item.href}
                        href={item.href}
                        className={`${styles.bottomNavItem} ${pathname === item.href ? styles.bottomNavItemActive : ''}`}
                    >
                        <span className={styles.bottomNavIcon}>{item.icon}</span>
                        <span>{item.label}</span>
                    </Link>
                ))}
                <ThemeToggle compact className={styles.bottomNavTheme} />
                <button
                    className={styles.bottomNavLogout}
                    onClick={() => signOut({ callbackUrl: '/login' })}
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                        <polyline points="16 17 21 12 16 7" />
                        <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                    <span>Logout</span>
                </button>
            </nav>
        </div>
    );
}
