"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Avatar,
  Button,
  IconButton,
  Menu,
  TopBar,
  cn,
} from "@/design-system";
import {
  Archive,
  BarChart3,
  Coins,
  FileText,
  Landmark,
  LayoutGrid,
  MoreHorizontal,
  Percent,
  Search,
  Settings,
  Target,
  Users,
  Wallet,
  Zap,
} from "@/design-system/icons";
import { useAuth } from "@/features/portfolio/PortfolioProvider";
import { haptic } from "@/shared/utils/haptics";
import { isSubNavActive, type MenuLink, type TabConfig } from "./nav-config";

const MENU_ICON: Record<MenuLink["icon"], React.ReactNode> = {
  grid: <LayoutGrid />,
  target: <Target />,
  settings: <Settings />,
  rate: <Percent />,
  coins: <Coins />,
  wallet: <Wallet />,
  chart: <BarChart3 />,
  archive: <Archive />,
  place: <Landmark />,
  loan: <Landmark />,
  check: <FileText />,
  subscription: <Zap />,
  person: <Users />,
};

/** The active sub tab is always in view, also after a deep link. */
const showActive = (el: HTMLAnchorElement | null) => {
  const nav = el?.parentElement;
  if (el && nav && nav.scrollWidth > nav.clientWidth) el.scrollIntoView({ inline: "center", block: "nearest" });
};

/** Header for tab root screens: title, sub navigation and one ⋯ menu. */
export function TabHeader({
  tab,
  pathname,
  onSearch,
}: {
  tab: TabConfig;
  pathname: string;
  onSearch: () => void;
}) {
  const router = useRouter();
  const { user } = useAuth();

  if (tab.key === "home") {
    return (
      <TopBar
        title="خرجوک"
        leading={
          <Link
            href="/settings"
            aria-label="تنظیمات"
            onClick={() => haptic("selection")}
            className="ds-focus rounded-full"
          >
            <Avatar size="sm" tone="lilac" name={user?.email ?? "خرجوک"} />
          </Link>
        }
        actions={
          <IconButton aria-label="جستجو" icon={<Search />} onClick={onSearch} />
        }
      />
    );
  }

  return (
    <div className="sticky top-0 z-(--ds-z-sticky) bg-canvas/85 backdrop-blur-xl">
      <TopBar
        sticky={false}
        className="bg-transparent backdrop-blur-none"
        title={tab.title}
        actions={
          <>
            <IconButton
              aria-label="جستجو"
              icon={<Search />}
              onClick={onSearch}
            />
            {tab.menu ? (
              <Menu
                trigger={
                  tab.menuLabel ? (
                    <Button size="sm" variant="secondary" startIcon={<LayoutGrid />}>
                      {tab.menuLabel}
                    </Button>
                  ) : (
                    <IconButton
                      aria-label="گزینه‌های بیشتر"
                      icon={<MoreHorizontal />}
                    />
                  )
                }
                items={tab.menu.map((m) => ({
                  key: m.href,
                  label: m.label,
                  icon: MENU_ICON[m.icon],
                  onSelect: () => router.push(m.href),
                }))}
              />
            ) : null}
          </>
        }
      />
      {tab.subNav && (
        <nav
          aria-label={tab.title}
          className="flex gap-2 overflow-x-auto px-(--ds-gutter) pb-3 scrollbar-hide"
        >
          {tab.subNav.map((item) => {
            const active = isSubNavActive(item, pathname);
            return (
              <Link
                key={item.href}
                ref={active ? showActive : undefined}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => haptic("selection")}
                className={cn(
                  "ds-focus inline-flex h-9 shrink-0 items-center rounded-full px-4 text-caption font-medium transition-colors",
                  active
                    ? "bg-accent text-fg-on-accent"
                    : "bg-hover text-fg-muted hover:text-fg",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
