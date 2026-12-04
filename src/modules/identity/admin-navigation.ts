import { hasPermission, type StaffRole, type Permission } from './roles';
export const adminSections: { slug: string; label: string; permission: Permission; description: string }[] = [
  { slug: 'notifications', label: 'Notifications', permission: 'bookings.read', description: 'Operational alerts, push devices and your notification preferences.' },
  { slug: 'email', label: 'Email & Notifications', permission: 'integrations.manage', description: 'Check booking messages and email service status.' },
  { slug: 'more', label: 'More', permission: 'catalog.read', description: 'Business settings, communication and your account.' },
  { slug: 'products', label: 'Products', permission: 'catalog.read', description: 'Manage product details, fares, shared inventory and homepage publication.' },
  { slug: 'catalog', label: 'Suppliers', permission: 'catalog.manage', description: 'Manage supplier details and contacts.' },
  { slug: 'departures', label: 'Tours', permission: 'departures.manage', description: 'Manage departure dates, availability and day-specific prices.' },
  { slug: 'bookings', label: 'Bookings', permission: 'bookings.read', description: 'Find bookings, check guests in and record meeting-point payments.' },
  { slug: 'live-map', label: 'Live Map', permission: 'tracking.manage', description: 'Edit and publish operational routes and stops, and manage van operating hours.' },
  { slug: 'route-stops', label: 'Route stops', permission: 'content.manage', description: 'Edit stop names and images while Live Map controls positioning and journey status.' },
  { slug: 'partners', label: 'Partners', permission: 'content.manage', description: 'Manage homepage partner logos, websites and display order.' },
  { slug: 'reviews', label: 'Guest Reviews', permission: 'content.manage', description: 'Curate genuine guest reviews and homepage display settings.' },
  { slug: 'content', label: 'Website content', permission: 'content.manage', description: 'Choose what visitors see, edit images and preview your changes.' },
];
export function navigationFor(role: StaffRole) { return adminSections.filter(section => hasPermission(role, section.permission)); }

export function adminLandingSection(role: StaffRole) {
  return hasPermission(role, 'bookings.read') ? 'bookings' : 'content';
}
