export const visibleTopLevelRouteNames = ["index", "chat", "terminal", "more"] as const;

export const hiddenTopLevelRouteNames = ["projects", "usage", "runs", "inbox"] as const;

export const topLevelRouteMeta = {
  chat: { icon: "message-square", label: "Chat", visible: true },
  index: { icon: "home", label: "Home", visible: true },
  inbox: { icon: "inbox", label: "Inbox", visible: false },
  more: { icon: "more-horizontal", label: "More", visible: true },
  projects: { icon: "folder", label: "Projects", visible: false },
  runs: { icon: "terminal", label: "Runs", visible: false },
  terminal: { icon: "terminal", label: "CLI", visible: true },
  usage: { icon: "pie-chart", label: "Usage", visible: false },
} as const;

export type TopLevelRouteName = keyof typeof topLevelRouteMeta;

export function isVisibleTopLevelRoute(routeName: string): routeName is (typeof visibleTopLevelRouteNames)[number] {
  return visibleTopLevelRouteNames.includes(routeName as (typeof visibleTopLevelRouteNames)[number]);
}

export function getVisibleTopLevelRoutes<Route extends { name: string }>(routes: Route[]) {
  return routes.filter((route) => isVisibleTopLevelRoute(route.name));
}
