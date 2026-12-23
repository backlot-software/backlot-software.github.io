// @ts-check
import starlight from '@astrojs/starlight';
import tailwindcss from '@tailwindcss/vite';
import mermaid from 'astro-mermaid';
import { defineConfig, envField } from 'astro/config';
import { sidebar, siteDescription, siteTitle } from './src/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://docs.backlot.software',
  env: {
    schema: {
      PUBLIC_AI_ENABLED: envField.boolean({ context: 'client', access: 'public', default: true }),
      PUBLIC_NOUSAI_PROXY_URL: envField.string({ context: 'client', access: 'public', optional: true, url: true })
    }
  },
  integrations: [
    mermaid({
      theme: 'dark',
      autoTheme: true
    }),
    starlight({
      title: siteTitle,
      description: siteDescription,
      components: {
        Header: './src/components/Navbar.astro',
        Hero: './src/components/HomeHero.astro',
        PageTitle: './src/components/PageTitle.astro',
        Sidebar: './src/components/Sidebar.astro'
      },
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/backlot-software' }],
      sidebar,
      customCss: ['./src/styles/global.css']
    })
  ],
  vite: {
    plugins: [tailwindcss()]
  }
});
