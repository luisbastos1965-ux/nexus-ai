import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'NEXUS AI — Área de Integração',
    short_name: 'NEXUS AI',
    description: 'Tutor local para Área de Integração (M1–M6) com fontes citadas e guiões de recuperação.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0b1120',
    theme_color: '#2563eb',
    orientation: 'portrait-primary',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
