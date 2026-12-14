import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import esbuild from 'esbuild';
import { compile, evaluate } from '@mdx-js/mdx';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import chokidar from 'chokidar';
import Prism from 'prismjs'; // This line must remain although unused for build to work.
import 'prismjs/components/prism-javascript.js';
import 'prismjs/components/prism-typescript.js';
import 'prismjs/components/prism-jsx.js';
import 'prismjs/components/prism-tsx.js';
import 'prismjs/components/prism-css.js';
import 'prismjs/components/prism-bash.js';
import 'prismjs/components/prism-json.js';
import 'prismjs/components/prism-markdown.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

// Configuration
const CONFIG = {
  srcDir: path.join(__dirname, 'src'),
  distDir: path.join(__dirname, 'dist'),
  publicDir: path.join(__dirname, 'public'),
  blogsDir: path.join(__dirname, 'src', 'blogs'),
  rawBlogsDir: path.join(__dirname, 'src', 'blogs', 'raw'),
  pagesDir: path.join(__dirname, 'src', 'pages'),
  secretsDir: path.join(__dirname, 'secrets'),
  componentsDir: path.join(__dirname, 'src', 'components'),
  stylesFile: path.join(__dirname, 'src', 'styles.css'),
  isDev: process.argv.includes('--dev')
};

// Utility functions
const ensureDir = (dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

const copyDir = (src, dest) => {
  ensureDir(dest);
  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
};

// const slugify = (text) => {
//   return text
//     .toLowerCase()
//     .replace(/[^\w\s-]/g, '')
//     .replace(/[\s_-]+/g, '-')
//     .replace(/^-+|-+$/g, '');
// };

// CSS Processing
const processCss = async () => {
  console.log('📦 Processing CSS...');

  const css = fs.readFileSync(CONFIG.stylesFile, 'utf8');

  const result = await postcss([
    tailwindcss(),
    autoprefixer()
  ]).process(css, { from: CONFIG.stylesFile });

  const outputPath = path.join(CONFIG.distDir, 'styles.css');
  fs.writeFileSync(outputPath, result.css);

  console.log('✅ CSS processed');
};

// Client-side JavaScript Processing
const processClientJs = async () => {
  console.log('📦 Processing client-side JavaScript...');

  const clientPath = path.join(CONFIG.srcDir, 'client.js');
  const outputPath = path.join(CONFIG.distDir, 'client.js');

  try {
    const result = await esbuild.build({
      entryPoints: [clientPath],
      bundle: true,
      minify: !CONFIG.isDev,
      format: 'iife',
      target: 'es2017',
      outfile: outputPath,
      platform: 'browser'
    });

    console.log('✅ Client-side JavaScript processed');
  } catch (error) {
    console.error('❌ Error processing client-side JavaScript:', error);
  }
};

// MDX Blog Processing
const processMdxDirectory = async (dirPath, outputSubdir) => {
  if (!fs.existsSync(dirPath)) {
    return [];
  }

  const blogFiles = fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.mdx'))
    .map((entry) => entry.name);

  const blogs = [];

  for (const file of blogFiles) {
    const filePath = path.join(dirPath, file);
    const content = fs.readFileSync(filePath, 'utf8');

    // Use MDX evaluate to get all exports from the MDX file
    const { default: MDXContent, ...metadata } = await evaluate(content, {
      ...React,
      Fragment: React.Fragment,
      jsx: React.createElement,
      jsxs: React.createElement,
      baseUrl: path.dirname(filePath),
    });

    // Compile MDX to program format
    const compiled = await compile(content, {
      outputFormat: 'program',
      development: CONFIG.isDev,
      jsxImportSource: 'react'
    });

    const slug = path.basename(file, '.mdx');
    const blogData = {
      slug,
      ...metadata,
      compiled: compiled.toString(),
      filename: file
    };

    blogs.push(blogData);

    // Create individual blog page
    await createBlogPage(blogData, outputSubdir);
  }

  return blogs;
};

const processMdxBlogs = async () => {
  console.log('📝 Processing MDX blogs...');
  const blogs = await processMdxDirectory(CONFIG.blogsDir, 'blogs');
  console.log(`✅ Processed ${blogs.length} blog posts`);
  return blogs.sort((a, b) => new Date(b.date) - new Date(a.date));
};

const processRawMdxBlogs = async () => {
  console.log('📝 Processing raw MDX blogs...');
  const rawBlogs = await processMdxDirectory(CONFIG.rawBlogsDir, 'raw');
  console.log(`✅ Processed ${rawBlogs.length} raw blog posts`);
  return rawBlogs;
};

// Create individual blog page
const createBlogPage = async (blog, outputSubdir = 'blogs') => {
  const blogDir = path.join(CONFIG.distDir, outputSubdir, blog.slug);
  ensureDir(blogDir);

  const tempPrefix = `${outputSubdir}-${blog.slug}`;

  // Create temporary MDX component file
  const tempMdxPath = path.join(CONFIG.distDir, `temp-mdx-${tempPrefix}.js`);
  fs.writeFileSync(tempMdxPath, blog.compiled);

  // Create a temporary component file for the blog
  const tempComponentPath = path.join(CONFIG.distDir, `temp-blog-${tempPrefix}.js`);

  const componentCode = `
import React from 'react';
import BlogPost from '../src/components/BlogPost.jsx';
import MDXContent from './temp-mdx-${tempPrefix}.js';

const BlogPage = () => {
  return React.createElement(
    BlogPost,
    {
      title: ${JSON.stringify(blog.title)},
      description: ${JSON.stringify(blog.description)},
      date: ${JSON.stringify(blog.date)},
      rawLink: ${JSON.stringify(blog.rawLink || null)}
    },
    React.createElement(MDXContent, {})
  );
};

export default BlogPage;
`;

  fs.writeFileSync(tempComponentPath, componentCode);

  try {
    // Bundle the component
    const result = await esbuild.build({
      entryPoints: [tempComponentPath],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      write: false,
      external: ['react', 'react-dom'],
      jsx: 'automatic'
    });

    // Execute the bundled code to get the component
    const bundledCode = result.outputFiles[0].text;
    const module = { exports: {} };
    const func = new Function('module', 'exports', 'require', bundledCode);
    func(module, module.exports, require);

    const BlogComponent = module.exports.default;
    const html = renderToStaticMarkup(React.createElement(BlogComponent));

    fs.writeFileSync(path.join(blogDir, 'index.html'), `<!DOCTYPE html>${html}`);

  } catch (error) {
    console.error(`❌ Error creating blog page for ${outputSubdir}/${blog.slug}:`, error);
  } finally {
    // Clean up temp files
    if (fs.existsSync(tempComponentPath)) {
      fs.unlinkSync(tempComponentPath);
    }
    if (fs.existsSync(tempMdxPath)) {
      fs.unlinkSync(tempMdxPath);
    }
  }
};

// Create static pages
const createStaticPages = async (blogs) => {
  console.log('📄 Creating static pages...');

  const pages = [
    { name: 'home', path: '/' },
    { name: 'blogs', path: '/blogs/' },
    { name: 'speaking', path: '/speaking/' },
    { name: 'about', path: '/about/' },
    { name: 'resume', path: '/resume/' },
    { name: 'resumeside', path: '/resumeside/' },
    { name: 'columbusSpeakers', path: '/columbus-speakers/' },
    { name: 'columbusMeetups', path: '/columbus-meetups/' },
    { name: 'meetupList', path: '/meetup-list/' },
    { name: 'disc', path: '/disc/' },
  ];

  for (const page of pages) {
    await createStaticPage(page, blogs);
  }

  console.log('✅ Static pages created');
};

// Load secrets data if available
const loadSecretsData = () => {
  const secretsPath = path.join(__dirname, 'secrets', 'resume.json');
  if (fs.existsSync(secretsPath)) {
    try {
      return JSON.parse(fs.readFileSync(secretsPath, 'utf8'));
    } catch (error) {
      console.warn('⚠️  Warning: Could not parse secrets/resume.json:', error.message);
      return null;
    }
  }
  return null;
};

const createStaticPage = async (page, blogs) => {
  const tempComponentPath = path.join(CONFIG.distDir, `temp-page-${page.name}.js`);

  // Load secrets data for resume page
  const secretsData = page.name.substr(0, 6) === 'resume' ? loadSecretsData() : null;

  // Build props object
  const props = { blogs: JSON.stringify(blogs) };
  if (secretsData) {
    props.address = JSON.stringify(secretsData.address);
    props.phone = JSON.stringify(secretsData.phone);
    props.email = JSON.stringify(secretsData.email);
  }

  const componentCode = `
import React from 'react';
import ${page.name.charAt(0).toUpperCase() + page.name.slice(1)}Page from '../src/pages/${page.name}.jsx';

const Page = () => {
  return React.createElement(${page.name.charAt(0).toUpperCase() + page.name.slice(1)}Page, {
    ${Object.entries(props).map(([key, value]) => `${key}: ${value}`).join(',\n    ')}
  });
};

export default Page;
`;

  fs.writeFileSync(tempComponentPath, componentCode);

  try {
    const result = await esbuild.build({
      entryPoints: [tempComponentPath],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      write: false,
      external: ['react', 'react-dom'],
      jsx: 'automatic'
    });

    const bundledCode = result.outputFiles[0].text;
    const module = { exports: {} };
    const func = new Function('module', 'exports', 'require', bundledCode);
    func(module, module.exports, require);

    const PageComponent = module.exports.default;
    const html = renderToStaticMarkup(React.createElement(PageComponent));

    // Create directory structure
    if (page.path === '/') {
      fs.writeFileSync(path.join(CONFIG.distDir, 'index.html'), `<!DOCTYPE html>${html}`);
    } else {
      const pageDir = path.join(CONFIG.distDir, page.path);
      ensureDir(pageDir);
      fs.writeFileSync(path.join(pageDir, 'index.html'), `<!DOCTYPE html>${html}`);
    }

  } catch (error) {
    console.error(`❌ Error creating page ${page.name}:`, error);
  } finally {
    if (fs.existsSync(tempComponentPath)) {
      fs.unlinkSync(tempComponentPath);
    }
  }
};

// Global variables for development server
let devServer = null;
let devWatcher = null;

// Development server
const startDevServer = () => {
  console.log('🚀 Starting development server...');

  // Close existing watcher if it exists
  if (devWatcher) {
    devWatcher.close();
  }

  devWatcher = chokidar.watch([CONFIG.srcDir], {
    ignored: /node_modules/,
    persistent: true
  });

  devWatcher.on('change', async (filePath) => {
    console.log(`📁 File changed: ${filePath}`);
    await buildStatic(); // Only rebuild static files, don't restart server
  });

  // Only start server if it's not already running
  if (!devServer) {
    // Simple HTTP server
    const http = require('http');
    const url = require('url');

    devServer = http.createServer((req, res) => {
      const parsedUrl = url.parse(req.url);
      let pathname = parsedUrl.pathname;

      // Default to index.html for directories
      if (pathname.endsWith('/')) {
        pathname += 'index.html';
      }

      let filePath = path.join(CONFIG.distDir, pathname);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }

      if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath);
        const contentType = {
          '.html': 'text/html',
          '.css': 'text/css',
          '.js': 'application/javascript',
          '.json': 'application/json',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.ico': 'image/x-icon'
        }[ext] || 'text/plain';

        res.writeHead(200, { 'Content-Type': contentType });
        fs.createReadStream(filePath).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
    });

    const PORT = 4000;
    devServer.listen(PORT, () => {
      console.log(`✅ Dev server running at http://localhost:${PORT}`);
    });
  }
};

// Build static files only (for file watcher)
const buildStatic = async () => {
  console.log('🔄 Rebuilding static files...');

  // Clean dist directory
  if (fs.existsSync(CONFIG.distDir)) {
    fs.rmSync(CONFIG.distDir, { recursive: true });
  }
  ensureDir(CONFIG.distDir);

  // Copy public files
  if (fs.existsSync(CONFIG.publicDir)) {
    copyDir(CONFIG.publicDir, CONFIG.distDir);
    console.log('📁 Public files copied');
  }

  try {
    // Process client-side JavaScript
    await processClientJs();

    // Process blogs and raw blogs
    const blogs = await processMdxBlogs();
    await processRawMdxBlogs();

    const readyBlogs = blogs.filter((blog) => blog.draft !== true);

    // Create static pages
    await createStaticPages(readyBlogs);

    // Process CSS after HTML generation so Tailwind scans generated output too
    await processCss();

    console.log('✅ Static files rebuilt successfully!');

  } catch (error) {
    console.error('❌ Static rebuild failed:', error);
  }
};

// Main build function
const build = async () => {
  console.log('🏗️  Starting build process...');

  // Clean dist directory
  if (fs.existsSync(CONFIG.distDir)) {
    fs.rmSync(CONFIG.distDir, { recursive: true });
  }
  ensureDir(CONFIG.distDir);

  // Copy public files
  if (fs.existsSync(CONFIG.publicDir)) {
    copyDir(CONFIG.publicDir, CONFIG.distDir);
    console.log('📁 Public files copied');
  }

  try {
    // Process client-side JavaScript
    await processClientJs();

    // Process blogs and raw blogs
    const blogs = await processMdxBlogs();
    await processRawMdxBlogs();

    const readyBlogs = blogs.filter((blog) => blog.draft !== true);

    // Create static pages
    await createStaticPages(readyBlogs);

    // Process CSS after HTML generation so Tailwind scans generated output too
    await processCss();

    console.log('🎉 Build completed successfully!');

    if (CONFIG.isDev) {
      startDevServer();
    }

  } catch (error) {
    console.error('❌ Build failed:', error);
    process.exit(1);
  }
};

// Run build
build();