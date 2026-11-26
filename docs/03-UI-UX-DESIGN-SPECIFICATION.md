# 03 — UI/UX Design Specification

> **Document ID:** `03-UI-UX-DESIGN-SPECIFICATION.md`  
> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers and AI agents implementing the React + TypeScript + Tailwind CSS frontend  
> **Related Docs:** [00-PROJECT-OVERVIEW.md](00-PROJECT-OVERVIEW.md), [01-PRODUCT-REQUIREMENTS.md](01-PRODUCT-REQUIREMENTS.md), [02-SYSTEM-ARCHITECTURE.md](02-SYSTEM-ARCHITECTURE.md)

---

## Table of Contents

1. [Design Philosophy](#1-design-philosophy)
2. [Design System Tokens](#2-design-system-tokens)
3. [Component Library Specification](#3-component-library-specification)
4. [Page Specifications](#4-page-specifications)
5. [Navigation Structure](#5-navigation-structure)
6. [Responsive Design Strategy](#6-responsive-design-strategy)
7. [Accessibility](#7-accessibility)
8. [Component Organization](#8-component-organization)

---

## 1. Design Philosophy

The **AI Codebase & Pull Request Analyzer** interface is built around a **Swiss-editorial developer SaaS aesthetic** that keeps dense technical information—source code, file trees, git diffs, RAG citations, and AI review findings—effortlessly scannable without generic SaaS clutter.

### Core Visual Principles

1. **Warm Paper Canvas with Blueprint Drafting Grids**  
   Public hero sections and technical canvases use crisp warm-paper surfaces (`#FAF9F5` / `#FFFFFF`) layered with a low-opacity `24px × 24px` subtle grid pattern (`rgba(17, 17, 16, 0.038)`). This signals architectural precision without competing with foreground typography or syntax-highlighted code.
2. **Monochrome Carbon Ink Paired with Surgical Developer Signals**  
   Instead of heavy rainbow gradients or drop shadows, primary structure relies on carbon ink (`#111110`), `1px` hairline rules, and `2px` architectural corners. High-contrast semantic ink is reserved strictly for domain meaning: **Pine Emerald** (`#0F766E` / `#E7F4F0`) for indexed vectors and verified line citations, **Signal Crimson** (`#B91C1C`) for `critical`/`high` PR findings and `-deletions`, **Compiler Amber** (`#B45309`) for `medium` findings and active indexing jobs, and **Cobalt Reference** (`#1D4ED8`) for `low`/queued states.
3. **High-Legibility Developer Typography**  
   UI prose, navigation, and headings use **Instrument Sans** (`sans-serif`), while slash-prefixed route pills (`/ features`, `/ architecture`), file paths, branch names, line numbers, commit SHAs, code blocks, and inline citations use **IBM Plex Mono** (`monospace`) with tabular numerals (`font-variant-numeric: tabular-nums`) so line numbers and metrics align vertically.
4. **Hairline Elevation & Tactile Micro-Interactions**  
   Cards use crisp `2px` architectural radii, `1px` hairline borders (`rgba(17, 17, 16, 0.14)`), generous internal padding (`16px`–`24px`), and clean mechanical hover states (such as split-prefix `.slash-pill` inversions and animated `1px` underline sweeps) rather than blurred box shadows.
5. **Trust Through Verifiability**  
   Every AI-generated claim in chat or PR reviews visually anchors back to source evidence using interactive citation pills (`file_path:startLine-endLine`) and severity-coded finding cards, reinforcing that AI assists rather than replaces developer judgment.

> [!NOTE]
> **Implementation Alignment (Tailwind CSS v4):** Design tokens are defined natively via CSS custom properties and Tailwind v4 `@theme` inside `frontend/src/styles/tokens.css` and `frontend/src/styles/globals.css`, avoiding separate legacy `tailwind.config.ts` duplication.

---

## 2. Design System Tokens

All design tokens live in `frontend/src/styles/tokens.css` (CSS variables + Tailwind CSS v4 `@theme` declarations) and are imported into `frontend/src/styles/globals.css` so components use consistent utility classes (`bg-paper`, `text-ink`, `border-hairline`, `text-primary-700`).

### 2.1 Color Palette

#### Core Paper, Carbon Ink & Developer Signal Colors

| Token | Hex / Value | Role & Usage |
| :--- | :--- | :--- |
| `--color-paper` | `#FAF9F5` | Warm architectural canvas background |
| `--color-surface` | `#FFFFFF` | Card, input, and workspace panel surface |
| `--color-stone` | `#F3F2EE` | Muted pill, secondary cell, and table tint |
| `--color-ink` | `#111110` | Primary carbon ink for headings, primary CTAs, and active frames |
| `--color-body` | `#3D3D3A` | Primary readable prose |
| `--color-quiet` | `#666660` | Metadata timestamps, labels, and empty placeholders |
| `--ga-hairline` | `rgba(17, 17, 16, 0.14)` | `1px` default card borders, table dividers, and layout rules |
| `--ga-border` | `rgba(17, 17, 16, 0.28)` | Interactive outlines and focus boundaries |
| `--color-primary-50` | `#E7F4F0` | Subtle citation chip surface and active file-tree selection |
| `--color-primary-200` | `#99D5C9` | Citation borders and inverted dark-surface highlights |
| `--color-primary-600` | `#0F766E` | Pine Emerald accent CTA fill (`#FFFFFF` text passes WCAG AA) |
| `--color-primary-700` | `#115E59` | High-contrast pine ink on light surfaces and citation pills |

#### Semantic & Severity Colors

| Category | Background (`50`) | Border (`200`) | Text / Icon (`700`) | Solid (`600`) | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Success** | `#E7F4F0` | `#99D5C9` | `#115E59` | `#0F766E` | Indexed repo, verified citations, `+additions` |
| **Warning** | `#FFFBEB` | `#FDE68A` | `#B45309` | `#D97706` | Indexing/analyzing in progress, medium-severity PR finding |
| **Error** | `#FEF2F2` | `#FECACA` | `#B91C1C` | `#DC2626` | Failed job, critical/high PR severity, `-deletions`, validation errors |
| **Info** | `#EFF6FF` | `#BFDBFE` | `#1D4ED8` | `#2563EB` | Queued job, low-severity PR finding, informational notices |

#### Drafting Grid & Halftone Texture (`frontend/src/styles/tokens.css` & `globals.css`)

```css
:root {
  --ga-paper: #faf9f5;
  --ga-ink: #111110;
  --ga-grid-line: rgba(17, 17, 16, 0.038);
  --ga-grid-size: 24px 24px;
}
```

### 2.2 Typography

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--font-sans` | `'Instrument Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` | Headings, UI prose, labels, navigation, tables |
| `--font-mono` | `'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace` | Slash route pills, code blocks, diffs, file paths, commit SHAs, line numbers, citations |

#### Type Scale

| Token | Font Size | Line Height | Weight(s) | Letter Spacing | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `xs` | `0.75rem` (`12px`) | `1rem` (`16px`) | `500`, `600` | `0.01em` | Badges, timestamps, table captions, line numbers |
| `sm` | `0.875rem` (`14px`) | `1.25rem` (`20px`) | `400`, `500`, `600` | `0em` | Form inputs, sidebar nav items, secondary descriptions, code |
| `base` | `1rem` (`16px`) | `1.5rem` (`24px`) | `400`, `500`, `600` | `-0.01em` | Primary prose, chat message paragraphs, modal body |
| `lg` | `1.125rem` (`18px`) | `1.75rem` (`28px`) | `500`, `600` | `-0.01em` | Card headers, sub-section titles |
| `xl` | `1.25rem` (`20px`) | `1.75rem` (`28px`) | `600` | `-0.015em` | Page section headings, modal titles |
| `2xl` | `1.5rem` (`24px`) | `2rem` (`32px`) | `600`, `700` | `-0.02em` | App page titles (`Dashboard`, `Repositories`, `PR Analysis`) |
| `3xl` | `1.875rem` (`30px`) | `2.25rem` (`36px`) | `700` | `-0.025em` | Public sub-page headings, stat card KPI numbers |
| `4xl` | `2.25rem` (`36px`) | `2.5rem` (`40px`) | `700` | `-0.03em` | Landing hero headline (scales to `3rem`/`48px` on `lg+` hero) |

### 2.3 Spacing Scale (`4px` Base Unit)

| Token | Multiplier | Pixels | Rem | Common Usage |
| :--- | :--- | :--- | :--- | :--- |
| `0.5` | `0.5 × 4px` | `2px` | `0.125rem` | Tight badge gap, inline icon offset |
| `1` | `1 × 4px` | `4px` | `0.25rem` | Citation pill padding, micro-gaps |
| `1.5` | `1.5 × 4px` | `6px` | `0.375rem` | Compact tag padding, icon-to-label gap |
| `2` | `2 × 4px` | `8px` | `0.5rem` | Input vertical padding, small element spacing |
| `3` | `3 × 4px` | `12px` | `0.75rem` | Button horizontal gap, compact card padding |
| `4` | `4 × 4px` | `16px` | `1rem` | Standard grid gap, list item padding |
| `5` | `5 × 4px` | `20px` | `1.25rem` | Standard card inner padding |
| `6` | `6 × 4px` | `24px` | `1.5rem` | Section gap, modal padding, dashboard card padding |
| `8` | `8 × 4px` | `32px` | `2rem` | Page header bottom margin, major panel separation |
| `10` | `10 × 4px` | `40px` | `2.5rem` | Auth card vertical padding, topbar height buffer |
| `12` | `12 × 4px` | `48px` | `3rem` | Public section spacing |
| `16` | `16 × 4px` | `64px` | `4rem` | Top navbar height (`h-16`), hero vertical rhythm |
| `20` | `20 × 4px` | `80px` | `5rem` | Landing section vertical padding |
| `24` | `24 × 4px` | `96px` | `6rem` | Hero top/bottom breathing room on desktop |

### 2.4 Border Radius, Shadows, Breakpoints, & Transitions

| Category | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| **Border Radius** | `sm` | `4px` (`0.25rem`) | Inline code snippets, checkboxes, small tag chips |
| | `md` | `8px` (`0.5rem`) | Buttons, inputs, dropdown items, sidebar nav links |
| | `lg` | `12px` (`0.75rem`) | Cards, alerts, code blocks, chat bubbles |
| | `xl` | `16px` (`1rem`) | Modals, feature cards, hero preview frame |
| | `2xl` | `24px` (`1.5rem`) | Landing showcase containers, gradient callout banners |
| | `full` | `9999px` | Avatars, status pills, search bar pills, toggle knobs |
| **Shadows** | `sm` | `0 1px 2px 0 rgba(15, 23, 42, 0.05)` | Cards at rest, inputs, sticky navbar hairline |
| | `md` | `0 4px 6px -1px rgba(15, 23, 42, 0.07), 0 2px 4px -2px rgba(15, 23, 42, 0.05)` | Hovering cards, dropdown menus, tooltips |
| | `lg` | `0 10px 15px -3px rgba(15, 23, 42, 0.08), 0 4px 6px -4px rgba(15, 23, 42, 0.05)` | Popovers, floating toast notifications |
| | `xl` | `0 20px 25px -5px rgba(15, 23, 42, 0.10), 0 8px 10px -6px rgba(15, 23, 42, 0.05)` | Centered modals, mobile slide-over drawer, hero showcase |
| **Breakpoints** | `sm` | `640px` | Large phones / landscape mobile |
| | `md` | `768px` | Tablets (2-column grids, split auth layouts) |
| | `lg` | `1024px` | Laptops (persistent sidebar appears, 3-column feature grid) |
| | `xl` | `1280px` | Desktops (wide file explorer + chat + citation split panes) |
| **Transitions** | `fast` | `150ms cubic-bezier(0.4, 0, 0.2, 1)` | Button hover, focus ring, checkbox check, tooltip fade |
| | `normal` | `200ms cubic-bezier(0.4, 0, 0.2, 1)` | Card elevation, tab indicator slide, dropdown open |
| | `slow` | `300ms cubic-bezier(0.22, 1, 0.36, 1)` | Mobile sidebar drawer slide, modal scale-in, progress bar fill |

### 2.5 Tailwind Configuration Example (`frontend/tailwind.config.ts`)

```ts
import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    screens: {
      sm: '640px',
      md: '768px',
      lg: '1024px',
      xl: '1280px',
    },
    extend: {
      colors: {
        mint: {
          50: '#E0F5F0',
          200: '#A8E6CF',
        },
        lavender: {
          50: '#E8E0F0',
          200: '#B8A9D4',
        },
        primary: {
          50: '#E0F5F0',
          200: '#A8E6CF',
          500: '#0D9488',
          600: '#0F766E',
          700: '#115E59',
        },
        secondary: {
          50: '#E8E0F0',
          200: '#B8A9D4',
          600: '#6D28D9',
          700: '#5B21B6',
        },
        accent: {
          500: '#0284C7',
          600: '#0369A1',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '12px',
        xl: '16px',
        '2xl': '24px',
      },
      transitionDuration: {
        fast: '150ms',
        normal: '200ms',
        slow: '300ms',
      },
    },
  },
  plugins: [],
};

export default config;
```

---

## 3. Component Library Specification

Every UI component resides in `src/components/ui/` (primitives), `src/components/layout/` (shells), or `src/components/features/` (domain widgets). All interactive primitives forward `ref`, accept `className` for safe extension, and preserve visible keyboard focus rings (`focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2`).

---

### 3.1 `Button`

- **Visual Appearance:** Rounded (`8px`) interactive control with centered icon + label alignment (`gap-2`), crisp `14px` medium-weight Inter typography, and subtle `150ms` transition on background and border.
- **Variants:**
  - `primary`: Solid `#0F766E` fill, `#FFFFFF` text, hover `#115E59`.
  - `secondary`: Soft mint/lavender tinted fill (`#E0F5F0` or `#F1F5F9`), `#0F172A` text, `#CBD5E1` border.
  - `outline`: Transparent background, `1px solid #CBD5E1` border, `#334155` text, hover `#F8FAFC`.
  - `ghost`: Transparent background, `#475569` text, hover `#F1F5F9`.
  - `danger`: Solid `#DC2626` fill, `#FFFFFF` text, hover `#B91C1C` (for disconnecting repos or deleting conversations).
- **Sizes:** `sm` (`h-8 px-3 text-xs`), `md` (`h-10 px-4 text-sm`), `lg` (`h-11 px-6 text-base`).
- **States:** `default`, `hover`, `active` (`scale-[0.99]`), `focus-visible`, `disabled` (`opacity-50 pointer-events-none`), `loading` (replaces leading icon with inline spinner while preserving button width).
- **Props:**

```ts
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}
```

- **Usage Guidelines:** Use one `primary` button per screen/section for the main action (e.g., `"Analyze PR"`, `"Connect & Index"`). Use `danger` only inside confirmation modals or destructive settings actions.

---

### 3.2 `Input`

- **Visual Appearance:** Single-line form field (`h-10`, `8px` radius, `#FFFFFF` background, `1px solid #E2E8F0`) with optional top label, leading/trailing icon slot (e.g., search magnifier, password eye toggle), and helper/error message below.
- **Variants:** `default`, `search` (rounded pill option or left search icon + clear `×` button), `monospace` (for branch names, API tokens, or repository slugs).
- **States:** `default`, `focus` (`border-primary-500 ring-2 ring-mint-200/60`), `error` (`border-red-500 ring-red-100` + red helper text), `disabled` (`bg-slate-100 text-slate-400 cursor-not-allowed`), `readOnly`.
- **Props:**

```ts
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftAddon?: React.ReactNode;
  rightAddon?: React.ReactNode;
  mono?: boolean;
}
```

- **Usage Guidelines:** Always associate `label` with `htmlFor` and `id`, and bind `aria-describedby` to the error or helper text element.

---

### 3.3 `TextArea`

- **Visual Appearance:** Multi-line field matching `Input` surface styling (`8px`–`12px` radius) with optional auto-grow behavior for the AI chat composer and character/line counter.
- **Variants:** `default` (fixed rows with vertical resize), `autoResize` (grows up to `maxRows` in AI chat input).
- **States:** `default`, `focus`, `error`, `disabled`.
- **Props:**

```ts
export interface TextAreaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  helperText?: string;
  error?: string;
  autoResize?: boolean;
  maxRows?: number;
  showCount?: boolean;
}
```

- **Usage Guidelines:** In the AI Chat composer, support `Enter` to submit and `Shift + Enter` for newline.

---

### 3.4 `Select`

- **Visual Appearance:** Accessible dropdown trigger button (`h-10`, `8px` radius, chevron icon) opening a floating popover list (`shadow-md`, `rounded-lg`, `1px solid #E2E8F0`) with optional search filter and item metadata (e.g., repo language badge or indexing status dot).
- **Variants:** `native` (simple form selections), `searchable` (used for repository selector in AI Chat and History filters).
- **States:** `closed`, `open`, `highlighted` (`bg-mint-50`), `selected` (checkmark icon), `disabled`, `error`.
- **Props:**

```ts
export interface SelectOption<T = string> {
  value: T;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface SelectProps<T = string> {
  label?: string;
  options: SelectOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  placeholder?: string;
  searchable?: boolean;
  error?: string;
  disabled?: boolean;
}
```

- **Usage Guidelines:** Use `searchable` whenever the list may exceed 8 items (e.g., choosing among connected GitHub repositories).

---

### 3.5 `Checkbox`

- **Visual Appearance:** `16px × 16px` rounded (`4px`) square box with `1.5px solid #CBD5E1` border, smooth check icon transition, and paired right-side label + optional description.
- **Variants:** `default`, `card` (selectable list item wrapper for batch repository selection).
- **States:** `unchecked`, `checked` (`bg-primary-600 border-primary-600 text-white`), `indeterminate` (minus bar for file/bulk selection), `focus-visible`, `disabled`.
- **Props:**

```ts
export interface CheckboxProps {
  id?: string;
  label: string;
  description?: string;
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}
```

- **Usage Guidelines:** Use for preference toggles, filter multi-selects, and agreement checkboxes; never use a checkbox for immediate navigation (use `Tabs` or links instead).

---

### 3.6 `Card`

- **Visual Appearance:** Container with `#FFFFFF` background, `12px` radius (`rounded-lg`), `1px solid #E2E8F0` hairline border, `shadow-sm`, and composable `CardHeader`, `CardBody`, and `CardFooter` subcomponents.
- **Variants:**
  - `default`: Pure white card with hairline border.
  - `interactive`: Adds `hover:border-mint-200 hover:shadow-md transition-normal cursor-pointer`.
  - `gradient`: Subtle `--gradient-mint-lavender` surface wash (`#E0F5F0` → `#E8E0F0`) for highlight callouts and onboarding banners.
  - `muted`: `#F8FAFC` background for nested summary panels.
- **States:** `static`, `hover` (interactive variant), `selected` (`ring-2 ring-primary-500 border-primary-500`).
- **Props:**

```ts
export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'interactive' | 'gradient' | 'muted';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}
```

- **Usage Guidelines:** Keep card nesting to at most 1 level inside another card. Maintain `20px` (`p-5`) or `24px` (`p-6`) internal padding on desktop.

---

### 3.7 `Badge`

- **Visual Appearance:** Compact pill (`rounded-full`, `px-2.5 py-0.5`, `12px` medium Inter or `JetBrains Mono` for branches/SHAs) communicating metadata, language, PR state, or finding severity.
- **Variants:** `neutral`, `mint`, `lavender`, `success`, `warning`, `error`, `info`, `outline`.
- **Sizes:** `sm` (`text-[11px] px-2 py-0.5`), `md` (`text-xs px-2.5 py-1`).
- **States:** `static`, `removable` (includes `×` button for active filter chips).
- **Props:**

```ts
export interface BadgeProps {
  children: React.ReactNode;
  variant?: 'neutral' | 'mint' | 'lavender' | 'success' | 'warning' | 'error' | 'info' | 'outline';
  size?: 'sm' | 'md';
  dot?: boolean;
  onRemove?: () => void;
  mono?: boolean;
}
```

- **Usage Guidelines:** Map PR finding severities strictly: `critical` (`error` solid/tinted), `high` (`error` tinted), `medium` (`warning`), `low` (`info`).

---

### 3.8 `Avatar`

- **Visual Appearance:** Circular (`rounded-full`) user or GitHub organization portrait with soft lavender/mint fallback initials when `src` is absent or fails to load.
- **Variants:** `image`, `initials`, `ai` (special lavender-mint gradient badge with spark icon for assistant messages).
- **Sizes:** `xs` (`24px`), `sm` (`32px`), `md` (`40px`), `lg` (`56px`).
- **States:** `loaded`, `fallback`, `withPresence` (optional `8px` status dot at bottom-right).
- **Props:**

```ts
export interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  variant?: 'user' | 'ai';
}
```

- **Usage Guidelines:** Always provide meaningful `name` so `alt={name}` and fallback initials (`"Maya Lin"` → `"ML"`) remain accessible.

---

### 3.9 `Modal`

- **Visual Appearance:** Centered overlay (`max-w-lg` default, `rounded-xl`, `shadow-xl`, `#FFFFFF` background) over a blurred backdrop (`bg-slate-900/40 backdrop-blur-[2px]`), containing sticky header, scrollable body, and action footer.
- **Variants:** `default` (`512px`), `wide` (`720px`, e.g., Connect GitHub Repo picker), `confirm` (`420px`, destructive confirmation).
- **States:** `closed`, `opening` (`300ms`), `open` (focus trapped inside modal), `closing`.
- **Props:**

```ts
export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeOnOverlayClick?: boolean;
}
```

- **Usage Guidelines:** Trap focus inside the modal while open, close on `Escape`, and return focus to the trigger button upon close.

---

### 3.10 `Alert`

- **Visual Appearance:** Inline banner (`rounded-lg`, `1px` semantic border, tinted `50`-level surface, leading status icon, bold title, concise body, optional action button/dismiss).
- **Variants:** `info`, `success`, `warning`, `error`.
- **States:** `visible`, `dismissed`.
- **Props:**

```ts
export interface AlertProps {
  variant: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
  action?: React.ReactNode;
  onDismiss?: () => void;
}
```

- **Usage Guidelines:** Use `Alert` for persistent contextual notices (e.g., *"Repository must finish indexing before starting AI Chat"*), and `Toast` for transient feedback.

---

### 3.11 `Toast`

- **Visual Appearance:** Floating notification card (`max-w-sm`, `rounded-lg`, `shadow-lg`, `1px solid #E2E8F0`) anchored to bottom-right on desktop (`bottom-5 right-5`) and top-center on mobile, with auto-dismiss timer bar.
- **Variants:** `success`, `error`, `warning`, `info`.
- **States:** `entering`, `visible`, `pausedOnHover`, `exiting`.
- **Props:**

```ts
export interface ToastItem {
  id: string;
  variant: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
  durationMs?: number; // default 4500ms
}
```

- **Usage Guidelines:** Render inside an `aria-live="polite"` region (`assertive` for errors). Limit visible stack to 3 toasts simultaneously.

---

### 3.12 `Tooltip`

- **Visual Appearance:** Compact dark popover (`#0F172A` surface, `#FFFFFF` text, `12px` text, `6px` radius, `shadow-md`) with a `4px` directional arrow appearing after a `200ms` hover/focus delay.
- **Variants:** `top`, `right`, `bottom`, `left`.
- **States:** `hidden`, `visible` (triggered on both mouse hover and keyboard `focus-visible`).
- **Props:**

```ts
export interface TooltipProps {
  content: React.ReactNode;
  placement?: 'top' | 'right' | 'bottom' | 'left';
  delayMs?: number;
  children: React.ReactElement;
}
```

- **Usage Guidelines:** Never hide essential information or interactive links inside a tooltip; use it for icon-only button labels (e.g., `"Copy code"`, `"Re-index repository"`).

---

### 3.13 `Tabs`

- **Visual Appearance:** Horizontal tab list (`border-b border-slate-200`) with `14px` medium labels, optional count badges (`Files (142)`), and an animated `2px` `#0F766E` bottom underline indicator.
- **Variants:** `underline` (Repository Detail tabs: `Overview | Files | AI Chat | Pull Requests`), `pill` (History page: `Conversations | PR Analyses`).
- **States:** `inactive` (`text-slate-500`), `hover` (`text-slate-900`), `active` (`text-primary-600 font-semibold`), `disabled`.
- **Props:**

```ts
export interface TabItem {
  id: string;
  label: string;
  badge?: string | number;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  variant?: 'underline' | 'pill';
}
```

- **Usage Guidelines:** Sync active tabs with URL path or query parameters so refreshing or sharing `/app/repos/:repoId?tab=pulls` preserves state.

---

### 3.14 `Dropdown`

- **Visual Appearance:** Triggered action menu (`min-w-[180px]`, `rounded-lg`, `#FFFFFF`, `1px solid #E2E8F0`, `shadow-lg`, `p-1.5`) supporting grouped items, keyboard shortcuts, and destructive red rows separated by a hairline divider.
- **Variants:** `menu` (user profile menu, repo row `...` actions), `filter` (multi-criteria PR status filter).
- **States:** `closed`, `open`, `itemHover` (`bg-slate-100`), `itemDisabled`.
- **Props:**

```ts
export interface DropdownItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface DropdownProps {
  trigger: React.ReactNode;
  items: DropdownItem[];
  align?: 'left' | 'right';
}
```

- **Usage Guidelines:** Support Arrow Up/Down navigation, `Enter` selection, and `Escape` dismissal.

---

### 3.15 `Sidebar`

- **Visual Appearance:** Fixed left vertical navigation rail (`256px` expanded, `72px` collapsed on tablet/toggle, slide-over drawer on mobile) with `#F8FAFC` background, `1px solid #E2E8F0` right border, project brand mark at top, primary links, and active user card at bottom.
- **Variants:** `expanded` (`w-64`), `collapsed` (`w-[72px]`, icon-only with tooltips), `mobileDrawer` (overlay slide-in).
- **States:** `activeItem` (`bg-mint-50 text-primary-700 border-l-2 border-primary-600 font-medium`), `hoverItem` (`bg-slate-100`), `default`.
- **Props:**

```ts
export interface SidebarNavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  badge?: string | number;
}

export interface SidebarProps {
  items: SidebarNavItem[];
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}
```

- **Usage Guidelines:** Keep top-level links concise (`Dashboard`, `Repositories`, `Conversations`, `Pull Requests`, `History`, `Settings`).

---

### 3.16 `Navbar`

- **Visual Appearance:** Sticky top horizontal bar (`h-16`, `bg-white/90 backdrop-blur-md`, `border-b border-slate-200`). Public variant displays logo, center navigation links, and `Login` / `Sign Up` CTAs; App variant displays mobile hamburger, breadcrumb/global command search (`⌘K`), indexing notification bell, and user avatar menu.
- **Variants:** `public`, `app`.
- **States:** `top` (transparent/clean), `scrolled` (`shadow-sm`), `mobileMenuOpen`.
- **Props:**

```ts
export interface NavbarProps {
  variant: 'public' | 'app';
  onOpenMobileMenu?: () => void;
  onOpenSearch?: () => void;
}
```

- **Usage Guidelines:** Ensure the sticky navbar never exceeds `64px` height on desktop so vertical viewport space remains dedicated to code and chat.

---

### 3.17 `Breadcrumb`

- **Visual Appearance:** Horizontal trail (`13px` Inter, `#64748B`, `/` or chevron separator) ending in current page title (`#0F172A`, `font-medium`), with monospace styling when displaying file paths inside File Explorer.
- **Variants:** `route` (e.g., `Repositories / taskflow-api / Pull Requests / #42`), `filePath` (e.g., `backend / src / services / ai.service.js`).
- **States:** `link` (`hover:text-primary-600 hover:underline`), `current` (`aria-current="page"`).
- **Props:**

```ts
export interface BreadcrumbItem {
  label: string;
  to?: string;
  mono?: boolean;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
}
```

- **Usage Guidelines:** Truncate middle segments with `...` on mobile screens (`< 640px`) while keeping root and current page visible.

---

### 3.18 `Pagination`

- **Visual Appearance:** Horizontal bar showing `"Showing 1–20 of 84 pull requests"` on the left and `Previous` / page numbers / `Next` buttons (`h-9 min-w-[36px] rounded-md`) on the right.
- **Variants:** `full` (desktop with page numbers + ellipsis), `compact` (mobile `Previous` / `Page 2 of 5` / `Next`).
- **States:** `default`, `activePage` (`bg-primary-600 text-white`), `disabled` (on page 1 or last page).
- **Props:**

```ts
export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}
```

- **Usage Guidelines:** Sync `page` query parameter with TanStack Query keys so browser Back/Forward works seamlessly.

---

### 3.19 `Skeleton`

- **Visual Appearance:** Soft `#E2E8F0` / `#F1F5F9` shimmer placeholder matching the exact geometry of loading cards, table rows, file tree nodes, or chat bubbles to prevent Cumulative Layout Shift (CLS).
- **Variants:** `text` (single/multi-line bars), `card` (repository or stat card silhouette), `tableRow`, `codeLines`, `circle` (avatar).
- **States:** `animating` (subtle CSS shimmer respecting `prefers-reduced-motion`).
- **Props:**

```ts
export interface SkeletonProps {
  variant?: 'text' | 'card' | 'tableRow' | 'codeLines' | 'circle';
  width?: string;
  height?: string;
  count?: number;
}
```

- **Usage Guidelines:** Show `Skeleton` during initial page fetch; keep previous data visible (`keepPreviousData`) when paginating or filtering.

---

### 3.20 `EmptyState`

- **Visual Appearance:** Centered vertical container (`py-12 px-6 text-center`) featuring a `56px` soft mint-lavender circular icon badge, crisp title, 1–2 sentence student-friendly guidance, and primary CTA button.
- **Variants:** `noRepos`, `noConversations`, `noPullRequests`, `noSearchResults`, `repoNotIndexed`.
- **States:** `default`, `actionLoading`.
- **Props:**

```ts
export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  primaryAction?: { label: string; onClick: () => void };
  secondaryAction?: { label: string; onClick: () => void };
}
```

- **Usage Guidelines:** Always provide a constructive next step (e.g., `"Connect your first repository"` or `"Clear active filters"`).

---

### 3.21 `ErrorState`

- **Visual Appearance:** Contained error card (`border-red-200 bg-red-50/60 rounded-xl p-6`) displaying an alert icon, human-readable explanation, optional collapsible technical error code/trace for debugging, and a `"Retry"` button.
- **Variants:** `inline` (inside a widget/panel), `fullPage` (route-level failure or 404/500 boundary).
- **States:** `default`, `retrying`.
- **Props:**

```ts
export interface ErrorStateProps {
  title?: string;
  message: string;
  errorCode?: string;
  onRetry?: () => void;
  variant?: 'inline' | 'fullPage';
}
```

- **Usage Guidelines:** Translate raw HTTP failures into actionable messages (e.g., `"AI service unavailable — verify Ollama or FastAPI is running on port 8000"`).

---

### 3.22 `CodeBlock`

- **Visual Appearance:** High-contrast dark developer surface (`#0F172A` canvas, `#1E293B` header bar) with file path / language label, line numbers (`JetBrains Mono`, `#64748B`), syntax highlighting, soft-mint line-range highlight (`rgba(168, 230, 207, 0.14)` + `3px solid #A8E6CF` left accent) for cited lines, and a one-click `"Copy"` button.
- **Variants:** `snippet` (inside chat bubbles or PR findings, max height with expand), `fileViewer` (full-height scrollable viewer in File Explorer), `diff` (green `+` / red `-` lines for PR patches).
- **States:** `default`, `copied` (button turns to `"Copied ✓"` for 2s), `highlightedLines` (scrolls smoothly into view on mount).
- **Props:**

```ts
export interface CodeBlockProps {
  code: string;
  language: string;
  filePath?: string;
  showLineNumbers?: boolean;
  startLineOffset?: number;
  highlightRange?: { start: number; end: number };
  variant?: 'snippet' | 'fileViewer' | 'diff';
  maxHeight?: string;
}
```

- **Usage Guidelines:** Always wrap long lines gracefully or enable horizontal scroll (`overflow-x-auto`) without breaking page layout width.

---

### 3.23 `FileTree`

- **Visual Appearance:** Hierarchical directory tree (`JetBrains Mono`, `13px`) with expand/collapse chevrons, folder and language-specific file icons, indentation guide lines (`1px solid #E2E8F0`), and optional change/finding count badges.
- **Variants:** `explorer` (full repository tree), `changedFiles` (PR changed files with `+additions / -deletions` indicator).
- **States:** `collapsed`, `expanded`, `selected` (`bg-mint-50 text-primary-700 font-medium`), `hover` (`bg-slate-100`).
- **Props:**

```ts
export interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children?: FileTreeNode[];
  badgeCount?: number;
  changeStatus?: 'added' | 'modified' | 'removed';
}

export interface FileTreeProps {
  nodes: FileTreeNode[];
  selectedPath?: string;
  expandedPaths: Set<string>;
  onToggleExpand: (path: string) => void;
  onSelectFile: (path: string) => void;
}
```

- **Usage Guidelines:** Implement full arrow-key tree navigation (`ArrowRight` expands, `ArrowLeft` collapses, `ArrowUp`/`Down` moves focus).

---

### 3.24 `ChatBubble`

- **Visual Appearance:** Asymmetric message layout inside AI Chat:
  - **User bubble:** Right-aligned, soft mint-lavender tint (`bg-mint-50 border border-mint-200/70`), `#0F172A` text, `rounded-2xl rounded-tr-sm`.
  - **Assistant bubble:** Left-aligned full-width-friendly card (`bg-white border border-slate-200 shadow-sm`), AI lavender spark avatar, rich Markdown renderer, embedded `CodeBlock`s, footer row of clickable citation pills (`backend/src/services/ai.service.js:24-58`), plus model/latency metadata (`ollama · llama3.1:8b · 1.4s`).
- **Variants:** `user`, `assistant`, `streaming` (blinking cursor + progressive markdown render).
- **States:** `complete`, `streaming`, `error` (inline retry prompt).
- **Props:**

```ts
export interface Citation {
  filePath: string;
  symbolName?: string;
  startLine: number;
  endLine: number;
  score?: number;
}

export interface ChatBubbleProps {
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  modelUsed?: string;
  latencyMs?: number;
  createdAt: string;
  isStreaming?: boolean;
  onCitationClick?: (citation: Citation) => void;
}
```

- **Usage Guidelines:** Clicking a citation pill navigates to `/app/repos/:repoId/files?path=...&start=...&end=...` (or opens a quick side-drawer preview on wide screens).

---

### 3.25 `StatusIndicator`

- **Visual Appearance:** Small animated or static `8px` dot paired with concise status label (`12px` medium) communicating asynchronous backend/BullMQ or PR states.
- **Variants & Mapping:**
  - `indexed` / `completed` / `merged`: Emerald `#059669` solid dot + `"Indexed"` / `"Completed"`
  - `indexing` / `analyzing` / `processing`: Pulsing amber/teal `#0D9488` dot + `"Indexing (64%)"`
  - `queued` / `pending`: Slate/Blue `#2563EB` dot + `"Queued"`
  - `failed` / `error`: Red `#DC2626` dot + `"Failed"`
- **States:** `static`, `pulsing` (for active BullMQ jobs).
- **Props:**

```ts
export interface StatusIndicatorProps {
  status: 'pending' | 'queued' | 'indexing' | 'processing' | 'indexed' | 'completed' | 'failed';
  label?: string;
  pulse?: boolean;
}
```

- **Usage Guidelines:** Never convey status by dot color alone; always pair with visible text for color-blind accessibility.

---

### 3.26 `ProgressBar`

- **Visual Appearance:** Horizontal track (`h-2`, `rounded-full`, `bg-slate-200`) with smooth animated fill (`bg-gradient-to-r from-primary-500 to-secondary-600` or `#0F766E`), optional percentage label (`64%`), and step caption (`"Chunking & embedding 128 / 200 files"`).
- **Variants:** `determinate` (`0–100%` for repository indexing), `indeterminate` (animated shimmer bar while awaiting initial PR diff fetch).
- **States:** `active`, `completed` (`#059669`), `error` (`#DC2626`).
- **Props:**

```ts
export interface ProgressBarProps {
  value?: number; // 0-100
  label?: string;
  sublabel?: string;
  variant?: 'determinate' | 'indeterminate';
  status?: 'active' | 'completed' | 'error';
}
```

- **Usage Guidelines:** Bind `role="progressbar"`, `aria-valuenow`, `aria-valuemin={0}`, and `aria-valuemax={100}`.

---

## 4. Page Specifications

All route paths below correspond to React Router v6 definitions in `frontend/src/App.tsx`. Protected routes (`/app/*`) check JWT validity via an auth guard and redirect unauthenticated visitors to `/login?redirect=<encodedPath>`.

---

### 4.1 Public Pages

#### Page 1: Landing Page (`/`)

- **Purpose:** Introduce the AI Codebase & Pull Request Analyzer, communicate its local-first free-tier architecture, and convert visitors to sign up or explore documentation.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| [Logo]  Features   Architecture   About          [Login]  [Sign Up ->] |
+------------------------------------------------------------------------+
|  Subtle Grid + Mint/Lavender Radial Glow                               |
|        [Badge: Local-First AI · Ollama + Qdrant + GitHub App]          |
|        Understand Any Codebase & Review PRs in Seconds                 |
|        Subheading explaining RAG + Code-Aware Chunking + BullMQ        |
|        [Get Started Free ->]    [Explore Architecture]                 |
|  +------------------------------------------------------------------+  |
|  | Interactive Workspace Mockup Preview (Chat + Citations + PR)     |  |
|  +------------------------------------------------------------------+  |
+------------------------------------------------------------------------+
|  3-Column Features Grid                                                |
|  [Code-Aware RAG]      [Automated PR Reviews]     [Local-First LLMs]   |
+------------------------------------------------------------------------+
|  Architecture Preview (3-Service Diagram + "View Full Architecture")   |
+------------------------------------------------------------------------+
|  Tech Stack Strip (React, Node.js, FastAPI, MongoDB, Qdrant, Ollama)   |
+------------------------------------------------------------------------+
|  About Snippet + Footer (GitHub Repo, Docs, Copyright)                 |
+------------------------------------------------------------------------+
```

- **Components Used:** `Navbar` (`public`), `Badge`, `Button`, `Card` (`gradient` & `interactive`), `CodeBlock` (static hero preview).
- **Interactions:** Smooth anchor scrolling; CTA buttons route to `/register` or `/architecture`; hover elevation on feature cards.
- **Responsive Behavior:** 3-column feature grid collapses to 1 column on mobile (`< 768px`), 2+1 on tablet, 3 columns on `lg+`. Hero mockup scales cleanly with horizontal overflow protection.
- **Data Requirements:** Static marketing content (zero blocking API calls).
- **Loading / Empty / Error States:** N/A (static build-time page; fallback image placeholder if preview asset loads lazily).

---

#### Page 2: Features Page (`/features`)

- **Purpose:** Deep-dive showcase of platform capabilities for developers evaluating the tool.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Public Navbar                                                          |
+------------------------------------------------------------------------+
| Hero Header: "Built for Code Comprehension & Confident PR Reviews"     |
+------------------------------------------------------------------------+
| [Feature Card 1: GitHub App & Webhooks]   [Feature Card 2: AST RAG]    |
| [Feature Card 3: Async BullMQ Workers]    [Feature Card 4: PR Audits]  |
| [Feature Card 5: File & Citation Jump]    [Feature Card 6: Ollama/Groq]|
+------------------------------------------------------------------------+
| Comparison Table: Generic Chat vs. Git-Analyzer Code-Aware RAG         |
+------------------------------------------------------------------------+
| Bottom CTA Banner ("Run Locally with Docker Compose")                  |
+------------------------------------------------------------------------+
```

- **Components Used:** `Navbar`, `Card`, `Badge`, `Button`, `CodeBlock` (example citation JSON/snippet).
- **Interactions:** Category filter pills (`All`, `RAG & Search`, `PR Automation`, `Infrastructure`) filter visible feature cards smoothly.
- **Responsive Behavior:** 2-column grid on `md+`, single-column stack on mobile; comparison table wraps in horizontal scroll container on `< 640px`.
- **Data Requirements:** Static feature catalog in `src/data/features.ts`.
- **Loading / Empty / Error States:** Static content; filter always matches at least one category.

---

#### Page 3: Architecture Page (`/architecture`)

- **Purpose:** Educate student developers and contributors on the three-service architecture (`React` → `Node.js` → `FastAPI` + `MongoDB` / `Qdrant` / `Redis`) with interactive Mermaid diagrams.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Public Navbar                                                          |
+------------------------------------------------------------------------+
| Page Title + Overview Summary (Link to 02-SYSTEM-ARCHITECTURE.md)      |
+------------------------------------------------------------------------+
| Diagram Selector Tabs:                                                 |
| [System Overview] [RAG Query Flow] [Repo Indexing] [PR Webhook Flow]   |
+------------------------------------------------------------------------+
| +--------------------------------------------------------------------+ |
| | Interactive Mermaid Canvas (+ Zoom In / Zoom Out / Reset / Copy)   | |
| +--------------------------------------------------------------------+ |
| | Step-by-Step Explanation Cards + Sample Request/Response Payload   | |
| +--------------------------------------------------------------------+ |
+------------------------------------------------------------------------+
```

- **Components Used:** `Navbar`, `Tabs`, `Card`, `Button`, `CodeBlock`, `Badge`.
- **Interactions:** Switching tabs renders the selected Mermaid diagram; zoom controls (`-`, `100%`, `+`) pan/scale diagram SVG; clicking a service node highlights its responsibility card below.
- **Responsive Behavior:** Diagram canvas supports pinch/horizontal scroll on mobile; step cards stack vertically below canvas.
- **Data Requirements:** Static Mermaid definitions and JSON payload examples mirroring [02-SYSTEM-ARCHITECTURE.md](02-SYSTEM-ARCHITECTURE.md).
- **Loading / Empty / Error States:** `Skeleton` while Mermaid JS dynamically renders SVG; `ErrorState` fallback displaying raw Mermaid source if SVG rendering fails.

---

#### Page 4: About Page (`/about`)

- **Purpose:** Present the project story, student learning objectives (full-stack + AI engineering), design decisions, and technology stack breakdown.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Public Navbar                                                          |
+------------------------------------------------------------------------+
| Story Banner (Soft Mint-Lavender Gradient Card)                        |
+------------------------------------------------------------------------+
| 2-Column Section:                                                      |
| [Learning Goals Checklist]         [Key Architectural Trade-offs]      |
+------------------------------------------------------------------------+
| Full Technology Stack Grid (Frontend, Backend, AI, Data, DevOps)       |
+------------------------------------------------------------------------+
| Footer                                                                 |
+------------------------------------------------------------------------+
```

- **Components Used:** `Navbar`, `Card`, `Badge`, `Button`.
- **Interactions:** External links to project documentation and GitHub repository (`target="_blank" rel="noreferrer"`).
- **Responsive Behavior:** 2-column sections collapse to 1 column on `< 768px`.
- **Data Requirements:** Static metadata.
- **Loading / Empty / Error States:** Static content.

---

#### Page 5: Login Page (`/login`)

- **Purpose:** Authenticate existing users with email/password or initiate GitHub OAuth sign-in.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Public Minimal Header ([<- Back to Home]   [Logo])                     |
+------------------------------------------------------------------------+
|                  +----------------------------------+                  |
|                  | Welcome back to Git-Analyzer     |                  |
|                  | Sign in to inspect repos & PRs   |                  |
|                  |                                  |                  |
|                  | [GitHub Icon] Continue w/ GitHub |                  |
|                  | ---------- or email ---------- |                  |
|                  | Email [                        ] |                  |
|                  | Password [                 ][eye]|                  |
|                  | [x] Remember me   Forgot?        |                  |
|                  | [         Sign In ->           ] |                  |
|                  |                                  |                  |
|                  | Don't have an account? Register  |                  |
|                  +----------------------------------+                  |
+------------------------------------------------------------------------+
```

- **Components Used:** `Card`, `Input`, `Checkbox`, `Button`, `Alert`.
- **Interactions:** Client-side validation on blur/submit; password visibility toggle; submits `POST /api/auth/login`; stores JWT in auth store (`useAuthStore`) and redirects to `/app/dashboard` (or `?redirect`).
- **Responsive Behavior:** Centered `max-w-md` card with `16px` horizontal viewport margin on mobile.
- **Data Requirements:**

```json
// POST /api/auth/login Request
{
  "email": "maya@example.edu",
  "password": "StrongPassword123!"
}

// 200 OK Response
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "6745a1b2c3d4e5f607182930",
    "name": "Maya Lin",
    "email": "maya@example.edu",
    "githubConnected": true
  }
}
```

- **Loading / Empty / Error States:** Submit button enters `isLoading` state and disables inputs; `401 Unauthorized` displays inline `Alert` (`"Invalid email or password"`).

---

#### Page 6: Registration Page (`/register`)

- **Purpose:** Allow new developers to create an account.
- **Wireframe Layout:** Centered `max-w-md` card matching Login Page with `Full Name`, `Email`, `Password` (with live strength indicator), `Confirm Password`, submit button, and link to `/login`.
- **Components Used:** `Card`, `Input`, `Button`, `Alert`, `ProgressBar` (password strength meter).
- **Interactions:** Real-time validation (email format, minimum 8 chars + number/symbol, password match check); submits `POST /api/auth/register`; stores JWT and navigates to `/app/dashboard`.
- **Responsive Behavior:** Identical responsive single-column centered card (`max-w-md`).
- **Data Requirements:** `POST /api/auth/register` `{ name, email, password }` returning `{ token, user }`.
- **Loading / Empty / Error States:** `409 Conflict` renders inline field error under email (`"An account with this email already exists"`).

---

### 4.2 Authenticated App Pages

#### Page 7: Dashboard (`/app/dashboard`)

- **Purpose:** High-level workspace command center showing repository/AI/PR metrics, recent activity, active indexing jobs, and quick actions.
- **Wireframe Layout:**

```text
+----------+-------------------------------------------------------------+
| Sidebar  | Top Bar: [Breadcrumb: Dashboard]   [Search ⌘K] [Bell] [Av]  |
|          +-------------------------------------------------------------+
|Dashboard | Welcome back, Maya           [+ Connect Repo] [Start Chat]  |
|Repos     +-------------------------------------------------------------+
|Chat      | [Connected Repos: 6] [Conversations: 14] [PRs Analyzed: 23] |
|PRs       +-------------------------------------------------------------+
|History   | Active Jobs (if any): [taskflow-api · Chunking 72% =====  ] |
|Settings  +------------------------------+------------------------------+
|          | Recent Activity Feed         | Quick Actions & Connected    |
|          | - PR #42 reviewed (2 high)   | GitHub App Status Card       |
|          | - Indexed backend-api        | - Connect new repository     |
|          | - Chat: "JWT middleware?"    | - Ask a codebase question    |
|          |                              | - Review latest open PR      |
+----------+------------------------------+------------------------------+
```

- **Components Used:** `AppLayout`, `Sidebar`, `Navbar`, `Card`, `Badge`, `Button`, `ProgressBar`, `StatusIndicator`, `Skeleton`, `EmptyState`.
- **Interactions:** Clicking any recent activity item navigates directly to that repository, chat conversation, or PR review. Active indexing jobs poll every `3s` via TanStack Query until `completed` or `failed`.
- **Responsive Behavior:** 3 stat cards stack `1 col` (`< 640px`), `3 cols` (`md+`). Two-column lower section stacks vertically on `< 1024px`.
- **Data Requirements:** `GET /api/dashboard/summary` returning `{ stats: { repositoriesCount, conversationsCount, pullRequestsAnalyzed }, activeJobs: [...], recentActivity: [...], githubConnected: boolean }`.
- **Loading / Empty / Error States:**
  - *Loading:* 3 card skeletons + 5 list-row skeletons.
  - *Empty (first-time user):* Gradient onboarding banner prompting `"Step 1: Install GitHub App"` → `"Step 2: Connect & Index a Repository"`.
  - *Error:* `ErrorState` with retry button.

---

#### Page 8: Repository List (`/app/repos`, plus `/app/repos/connect`)

- **Purpose:** Browse connected repositories, monitor indexing status, trigger re-indexing, and connect new repositories from the user's GitHub App installation.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Repositories                                    [+ Connect Repository] |
+------------------------------------------------------------------------+
| [Search by name or owner...      ] [Status: All v] [Language: All v]   |
+------------------------------------------------------------------------+
| +-------------------------+ +-------------------------+ +------------+ |
| | mayalin/taskflow-api    | | mayalin/ml-pipeline     | | acme/web   | |
| | Private · TypeScript    | | Public · Python         | | Private    | |
| | ● Indexed (142 files)   | | ◐ Indexing (58%)        | | ○ Failed   | |
| | Updated 12m ago         | | [======------]          | | [Retry]    | |
| | [Open] [Chat] [Reindex] | | [View Job]              | | [Details]  | |
| +-------------------------+ +-------------------------+ +------------+ |
+------------------------------------------------------------------------+
```

- **Components Used:** `Input` (`search`), `Select`, `Button`, `Card` (`interactive`), `Badge`, `StatusIndicator`, `ProgressBar`, `Modal` (Connect Repository picker fetching `GET /api/github/repositories`), `EmptyState`, `Skeleton`.
- **Interactions:** Debounced (`250ms`) search filter; status/language dropdown filters; `"Connect Repository"` opens modal listing GitHub App repos with `POST /api/repos` action; `"Re-index"` triggers `POST /api/repos/:repoId/index`.
- **Responsive Behavior:** Grid renders `1 col` (mobile), `2 cols` (`md`), `3 cols` (`xl`).
- **Data Requirements:** `GET /api/repos?search=&status=&language=&page=1`

```json
{
  "items": [
    {
      "id": "674a1d108e12ab0012c34001",
      "fullName": "mayalin/taskflow-api",
      "owner": "mayalin",
      "name": "taskflow-api",
      "description": "Task management REST API with Express and MongoDB",
      "private": true,
      "language": "TypeScript",
      "defaultBranch": "main",
      "indexingStatus": "indexed",
      "stats": { "fileCount": 142, "chunkCount": 684 },
      "lastIndexedAt": "2026-11-26T14:10:00Z"
    }
  ],
  "pagination": { "page": 1, "limit": 12, "total": 6 }
}
```

- **Loading / Empty / Error States:**
  - *Loading:* 6 `Card` skeletons in responsive grid.
  - *Empty:* `EmptyState` (`"No repositories connected yet"` with `"Connect GitHub Repository"` CTA, or `"No repositories match your filters"`).
  - *Error:* Inline `ErrorState` with `"Retry"` trigger.

---

#### Page 9: Repository Detail (`/app/repos/:repoId`)

- **Purpose:** Unified workspace header and tabbed hub for a single repository.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Breadcrumb: Repositories / mayalin/taskflow-api                        |
+------------------------------------------------------------------------+
| [Repo Icon] mayalin / taskflow-api  [Private]  [● Indexed]             |
| Task management REST API built with Express, MongoDB, and BullMQ       |
| Branch: main · Language: TypeScript · 142 files · 684 chunks           |
|                                   [Re-index Repo]  [Open on GitHub ↗]  |
+------------------------------------------------------------------------+
| Tabs: [Overview]   [Files]   [AI Chat]   [Pull Requests (4)]           |
+------------------------------------------------------------------------+
| Overview Tab Content:                                                  |
| +-----------------------------------+ +------------------------------+ |
| | Language Breakdown & Index Stats  | | Recent PRs & Conversations   | |
| | Last Commit: a94a8fe · 2h ago     | | - Chat: Auth flow (3 msgs)   | |
| | Vector Collection: code_embeddings| | - PR #42: Add rate limiter   | |
| +-----------------------------------+ +------------------------------+ |
+------------------------------------------------------------------------+
```

- **Components Used:** `Breadcrumb`, `Badge`, `StatusIndicator`, `Button`, `Tabs` (`underline`), `Card`, `ProgressBar` (shown if `indexingStatus === 'indexing'`), `Alert` (shown if `failed` or `pending`).
- **Interactions:** Switching tabs routes cleanly (`/app/repos/:repoId`, `/files`, `/chat`, `/pulls`) while keeping the shared Repository Header mounted. Clicking `"Re-index Repo"` opens confirmation or immediately enqueues job and polls status.
- **Responsive Behavior:** Header actions wrap below metadata on `< 768px`; tabs scroll horizontally on narrow screens (`overflow-x-auto`).
- **Data Requirements:** `GET /api/repos/:repoId` and `GET /api/repos/:repoId/indexing-status`.
- **Loading / Empty / Error States:** Header skeleton while fetching repo; `404` renders full-page `"Repository not found"` `ErrorState` with link back to `/app/repos`.

---

#### Page 10: File Explorer (`/app/repos/:repoId/files`)

- **Purpose:** Browse repository directory structure and read syntax-highlighted source files—especially when jumping directly from an AI Chat citation or PR finding.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Repository Header + Tabs ([Files] active)                              |
+------------------------+-----------------------------------------------+
| Filter files... [    ] | backend/src/middleware/verifyWebhook.js [Copy]|
| ▼ backend/             |-----------------------------------------------|
|   ▼ src/               |  1  import crypto from 'crypto';              |
|     ▼ middleware/      |  2                                            |
|       • auth.js        | 12▌ export function verifyGithubSignature(..) |
|       ► verifyWebhook  | 13▌   const sig = req.headers[...];           |
|     ► routes/          | 14▌   ... (Mint Highlighted Citation Range)   |
| ► frontend/            | 34▌ }                                         |
| ► ai-service/          |                                               |
+------------------------+-----------------------------------------------+
```

- **Components Used:** `FileTree`, `Input` (file path quick filter), `CodeBlock` (`fileViewer` variant), `Breadcrumb` (`filePath` variant), `Badge`, `Button` (`Ask AI about this file`).
- **Interactions:** Selecting a file fetches `GET /api/repos/:repoId/file?path=...`. URL query parameters `?path=backend/src/middleware/verifyWebhook.js&start=12&end=34` automatically expand parent folders, load the file, highlight lines `12–34` in soft mint, and scroll line `12` to viewport center. `"Ask AI about this file"` opens `/app/repos/:repoId/chat` prefilled with file context.
- **Responsive Behavior:** On `< 1024px`, File Tree renders inside a collapsible slide-over drawer toggled by a `"Browse Files"` button above the code viewer.
- **Data Requirements:** `GET /api/repos/:repoId/tree` and `GET /api/repos/:repoId/file?path=...`.
- **Loading / Empty / Error States:**
  - *Loading:* Tree skeleton on left; `codeLines` skeleton on right.
  - *Empty (no file selected):* `EmptyState` (`"Select a file from the tree to inspect its source"`).
  - *Binary/oversized file:* Informative card (`"Binary or oversized file (>250 KB) cannot be previewed inline"`).

---

#### Page 11: AI Chat (`/app/chat` and `/app/repos/:repoId/chat`)

- **Purpose:** Multi-turn natural-language RAG Q&A workspace grounded in the selected repository's vector index, displaying syntax-highlighted answers and clickable source citations.
- **Wireframe Layout:**

```text
+--------------------+---------------------------------------------------+
| [Select Repo    v] | Conversation: "Webhook & Auth Flow"   [+ New Chat]|
| [+ New Chat]       +---------------------------------------------------+
|--------------------+                                                   |
| History Threads    |  [User] How are GitHub webhooks verified?         |
| • Webhook & Auth   |                                                   |
| • BullMQ Queues    |  [AI] Incoming webhooks at POST /api/webhooks/... |
| • Qdrant Schema    |       +-----------------------------------------+ |
|                    |       | verifyWebhook.js                 [Copy] | |
|                    |       | 12  export function verifyGithub...     | |
|                    |       +-----------------------------------------+ |
|                    |       Citations:                                  |
|                    |       [📄 verifyWebhook.js:12-34] [📄 app.js:41]  |
|                    |       ollama · llama3.1:8b · 1.4s                 |
|                    +---------------------------------------------------+
|                    | [Ask a question about mayalin/taskflow-api...    ]|
|                    | [Enter to send · Shift+Enter newline]     [Send ->]|
+--------------------+---------------------------------------------------+
```

- **Components Used:** `Select` (searchable repo dropdown), `Button`, `ChatBubble`, `CodeBlock`, `Badge` (clickable citation pills), `TextArea` (`autoResize`), `Alert` (if selected repo is not yet `indexed`), `Skeleton`, `EmptyState`.
- **Interactions:**
  - Changing repository in the dropdown updates the conversation sidebar (`GET /api/repos/:repoId/conversations`).
  - Starter prompt chips (e.g., *"Explain the folder architecture"*, *"Trace authentication flow"*, *"Where are background jobs processed?"*) populate and send immediately in empty threads.
  - Submitting sends `POST /api/repos/:repoId/chat` (supporting streaming tokens/SSE or progressive loading state) and appends the assistant's `ChatBubble`.
  - Clicking any citation pill navigates to File Explorer (`?path=...&start=...&end=...`) or opens a split citation preview modal.
- **Responsive Behavior:** On mobile (`< 768px`), the chat workspace expands full-screen (`h-[calc(100dvh-64px)]`), and the conversation history sidebar becomes a top-bar drawer toggle so the message thread and sticky input composer occupy 100% of screen width.
- **Data Requirements:**
  - `GET /api/repos/:repoId/conversations`
  - `GET /api/conversations/:conversationId/messages`
  - `POST /api/repos/:repoId/chat`

```json
// POST /api/repos/:repoId/chat Response
{
  "conversationId": "674a22018e12ab0012c34099",
  "message": {
    "id": "674a22028e12ab0012c340aa",
    "role": "assistant",
    "content": "Incoming GitHub webhook payloads are validated using HMAC-SHA256...",
    "citations": [
      {
        "filePath": "backend/src/middleware/verifyWebhook.js",
        "symbolName": "verifyGithubSignature",
        "startLine": 12,
        "endLine": 34,
        "score": 0.91
      }
    ],
    "modelUsed": "ollama/llama3.1:8b",
    "latencyMs": 1420,
    "createdAt": "2026-11-26T14:30:12Z"
  }
}
```

- **Loading / Empty / Error States:**
  - *Repo not indexed:* Composer disabled with `Alert` + `"Index Repository Now"` button.
  - *Streaming/Waiting:* Animated assistant thinking bubble (`"Searching code_embeddings & synthesizing answer..."`).
  - *Empty thread:* Welcome screen with 3–4 suggested codebase starter prompts.
  - *Error:* Inline error bubble with `"Retry Question"` button preserving user's prompt text.

---

#### Page 12: PR List (`/app/pulls` and `/app/repos/:repoId/pulls`)

- **Purpose:** View synced GitHub pull requests across repositories or within a single repository, check AI analysis status, and trigger new reviews.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Pull Requests                                        [Sync from GitHub]|
+------------------------------------------------------------------------+
| [Search PR title or #number] [PR State: Open v] [Analysis: All v]      |
+------------------------------------------------------------------------+
| PR # & Title                 | Author    | PR State | AI Review | Act  |
|------------------------------+-----------+----------+-----------+------|
| #42 Add Redis rate limiter   | @mayalin  | ● Open   | ✓ 2 High  | View |
| #41 Refactor BullMQ retries  | @devon-k  | ● Merged | ◐ Queued  | View |
| #39 Update Express cors cfg  | @priya-s  | ● Open   | — Not run |[Anlz]|
+------------------------------------------------------------------------+
| Showing 1–10 of 24 pull requests                     [<] [1] [2] [3][>]|
+------------------------------------------------------------------------+
```

- **Components Used:** `Input`, `Select`, `Button`, `Badge`, `Avatar`, `StatusIndicator`, `Pagination`, `Skeleton`, `EmptyState`.
- **Interactions:** Clicking `"Analyze"` dispatches `POST /api/repos/:repoId/pulls/:prNumber/analyze`, switches row status to `Queued` / `Analyzing`, and polls until `Completed`. Clicking a row opens PR Analysis (`/app/repos/:repoId/pulls/:prNumber`).
- **Responsive Behavior:** On `< 768px`, the multi-column table transforms into stacked PR summary cards so no horizontal table scrolling is required.
- **Data Requirements:** `GET /api/repos/:repoId/pulls?state=open&page=1` (or `GET /api/pulls` for global view).
- **Loading / Empty / Error States:** 5 `tableRow` skeletons on fetch; `EmptyState` (`"No pull requests found"` with `"Sync from GitHub"` button); `ErrorState` on Octokit failure.

---

#### Page 13: PR Analysis (`/app/repos/:repoId/pulls/:prNumber`)

- **Purpose:** Display the AI-generated pull request summary, changed files list, and severity-grouped code review findings with actionable code suggestions.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Breadcrumb: taskflow-api / Pull Requests / #42                         |
+------------------------------------------------------------------------+
| PR #42: Add Redis rate limiter to auth endpoints   [Open] [Risk: High] |
| @mayalin wants to merge feat/rate-limit -> main · +184 / -22 (5 files) |
|                                     [Re-run Analysis] [View on GitHub↗]|
+------------------------------------------------------------------------+
| AI Executive Summary Card (Soft Mint-Lavender Gradient)                |
| "Introduces express-rate-limit backed by Redis... 4 findings detected."|
| Severity Breakdown: [1 Critical] [1 High] [1 Medium] [1 Low]           |
+------------------------------------------+-----------------------------+
| Findings Grouped by Severity             | Changed Files (5)           |
| ▼ CRITICAL (1)                           | • auth.routes.js (+45/-3)   |
| +--------------------------------------+ | • rateLimit.js   (+82/-0)   |
| | Unbounded Redis fallback on outage   | | • redis.js       (+18/-4)   |
| | backend/src/middleware/rateLimit.js  | | • app.js         (+12/-5)   |
| | Line 28 · [View in File Explorer ->] | | • auth.test.js   (+27/-10)  |
| | Description: ...                     | +-----------------------------+
| | Suggested Fix:                       | Filter by file or severity    |
| | [CodeBlock snippet with fix]         | [All Severities v]          |
| +--------------------------------------+                               |
| ▼ HIGH (1) ...  ▼ MEDIUM (1) ...                                       |
+------------------------------------------+-----------------------------+
```

- **Components Used:** `Breadcrumb`, `Badge` (severity & PR state), `Button`, `Card`, `FileTree` (`changedFiles` variant), `CodeBlock` (`snippet` / `diff`), `StatusIndicator`, `ProgressBar`, `Select`, `EmptyState` (when 0 issues found — `"Clean PR! No issues detected"`).
- **Interactions:** Clicking a file in the right-hand Changed Files list filters findings to that file. Clicking `"View in File Explorer"` opens `/app/repos/:repoId/files?path=...&start=...`. Clicking `"Re-run Analysis"` enqueues a new review job and tracks progress live.
- **Responsive Behavior:** Changed Files sidebar stacks above Findings as a collapsible accordion on `< 1024px`.
- **Data Requirements:** `GET /api/repos/:repoId/pulls/:prNumber/reviews`

```json
{
  "pullRequest": {
    "prNumber": 42,
    "title": "Add Redis rate limiter to auth endpoints",
    "author": "mayalin",
    "state": "open",
    "baseBranch": "main",
    "headBranch": "feat/rate-limit",
    "changedFiles": [
      { "path": "backend/src/middleware/rateLimit.js", "status": "added", "additions": 82, "deletions": 0 }
    ]
  },
  "latestReview": {
    "id": "674a31008e12ab0012c34510",
    "status": "completed",
    "summary": "Introduces Redis-backed rate limiting on /api/auth routes...",
    "overallRisk": "high",
    "counts": { "critical": 1, "high": 1, "medium": 1, "low": 1 },
    "findings": [
      {
        "id": "f-01",
        "severity": "critical",
        "category": "reliability",
        "filePath": "backend/src/middleware/rateLimit.js",
        "line": 28,
        "title": "Redis failure crashes middleware without passOnStoreError",
        "description": "If Redis temporarily disconnects, rate-limit store errors propagate as unhandled 500 errors on login.",
        "suggestion": "passOnStoreError: true, // Fail open with warning log during Redis outage"
      }
    ]
  }
}
```

- **Loading / Empty / Error States:**
  - *Queued/Processing:* Live `ProgressBar` + `StatusIndicator` (`"Analyzing diff against indexed repository context..."`).
  - *No analysis yet:* `EmptyState` with prominent `"Run AI PR Analysis"` CTA.
  - *Failed:* `ErrorState` with error diagnostic and `"Retry Analysis"` button.

---

#### Page 14: History (`/app/history`)

- **Purpose:** Unified searchable archive of all past AI codebase conversations and historical PR analysis runs across repositories.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Activity History                                                       |
+------------------------------------------------------------------------+
| Tabs (pill): [Conversations (18)]   [PR Analyses (23)]                 |
+------------------------------------------------------------------------+
| [Search keywords...]  [Repo: All Repos v]  [Date: Last 30 days v]      |
+------------------------------------------------------------------------+
| +--------------------------------------------------------------------+ |
| | Webhook signature verification?        mayalin/taskflow-api · 8 ms | |
| | "Incoming GitHub webhook payloads..."   Nov 26, 2026 · [Open Chat] | |
| +--------------------------------------------------------------------+ |
| | BullMQ retry & backoff policy          mayalin/taskflow-api · 4 ms | |
| +--------------------------------------------------------------------+ |
+------------------------------------------------------------------------+
| Pagination                                                             |
+------------------------------------------------------------------------+
```

- **Components Used:** `Tabs` (`pill`), `Input` (`search`), `Select` (repository & date range: `7d`, `30d`, `90d`, `All time`), `Card` (`interactive`), `Badge`, `Pagination`, `Dropdown` (delete item), `Skeleton`, `EmptyState`.
- **Interactions:** Switching between `Conversations` and `PR Analyses` tabs fetches corresponding paginated endpoints; selecting an item resumes the conversation in `/app/repos/:repoId/chat?conversationId=...` or opens `/app/repos/:repoId/pulls/:prNumber`.
- **Responsive Behavior:** Filter controls wrap cleanly into a 2-row stack on `< 640px`.
- **Data Requirements:** `GET /api/history/conversations?q=&repoId=&range=&page=1` and `GET /api/history/reviews?q=&repoId=&range=&page=1`.
- **Loading / Empty / Error States:** List skeletons while switching tabs/filters; `EmptyState` when search yields zero matches.

---

#### Page 15: Settings (`/app/settings`)

- **Purpose:** Manage user profile, connected GitHub App installations, and application/AI preferences.
- **Wireframe Layout:**

```text
+------------------------------------------------------------------------+
| Settings                                                               |
+------------------------------------------------------------------------+
| +--------------------------------------------------------------------+ |
| | Profile Information                                                | |
| | [Avatar ML]  Full Name [Maya Lin        ]  Email [maya@example.edu]| |
| |                                                    [Save Profile]  | |
| +--------------------------------------------------------------------+ |
| +--------------------------------------------------------------------+ |
| | Connected GitHub Account & App Installations                       | |
| | ● Connected as @mayalin · Installation #58291044 (Selected Repos)  | |
| | [Manage on GitHub ↗]                      [Reconnect / Add Repo]   | |
| +--------------------------------------------------------------------+ |
| +--------------------------------------------------------------------+ |
| | AI & Workspace Preferences                                         | |
| | Preferred LLM Provider: [Ollama (Local - Free) v]                  | |
| | Model Override:         [llama3.1:8b           ]                   | |
| | [x] Auto-analyze newly opened Pull Requests via GitHub Webhooks    | |
| | [x] Show line-score relevance badges on RAG citations              | |
| |                                                 [Save Preferences] | |
| +--------------------------------------------------------------------+ |
+------------------------------------------------------------------------+
```

- **Components Used:** `Card`, `Avatar`, `Input`, `Select`, `Checkbox`, `Button`, `Badge`, `StatusIndicator`, `Toast` (confirmation on save), `Modal` (if disconnecting GitHub account).
- **Interactions:** Saving profile (`PATCH /api/users/me`) or preferences (`PATCH /api/users/me/preferences`) triggers optimistic UI update + success toast. `"Manage on GitHub"` opens GitHub App installation settings URL; `"Reconnect"` launches GitHub App install flow (`/app/github/callback`).
- **Responsive Behavior:** Form grid transitions from 2 columns (`md+`) to 1 column (`< 768px`).
- **Data Requirements:** `GET /api/auth/me` and `GET /api/github/installations`.
- **Loading / Empty / Error States:** Form field skeletons during initial fetch; `Alert` if GitHub App is not yet connected; inline validation errors on invalid profile inputs.

---

## 5. Navigation Structure

The application separates **Public Marketing & Auth Routes** from the **Authenticated Workspace Shell** (`AppLayout`).

```mermaid
flowchart LR
    subgraph PublicNav["Public Top Navbar"]
        L["Logo (/)"]
        F["Features (/features)"]
        A["Architecture (/architecture)"]
        AB["About (/about)"]
        LI["Login (/login)"]
        SU["Sign Up (/register)"]
    end

    LI -->|"JWT Auth Success"| APP
    SU -->|"JWT Auth Success"| APP

    subgraph APP["Authenticated App Shell (Sidebar + Top Bar)"]
        D["Dashboard (/app/dashboard)"]
        R["Repositories (/app/repos)"]
        C["Conversations (/app/chat)"]
        P["Pull Requests (/app/pulls)"]
        H["History (/app/history)"]
        S["Settings (/app/settings)"]
    end

    R -->|"Select Repo"| RD["Repo Detail (/app/repos/:repoId)"]
    RD --> FE["File Explorer (.../files)"]
    RD --> RC["Repo Chat (.../chat)"]
    RD --> RP["PR List (.../pulls)"]
    RP --> PA["PR Analysis (.../pulls/:prNumber)"]
```

### Public Navigation Bar

| Slot | Items | Behavior |
| :--- | :--- | :--- |
| **Left** | Brand Mark + `"Git-Analyzer"` | Navigates to `/` |
| **Center** | `Features` (`/features`), `Architecture` (`/architecture`), `About` (`/about`) | Active route underlined in `#0F766E`; collapses into mobile drawer `< 768px` |
| **Right** | `Login` (ghost button → `/login`), `Sign Up` (primary button → `/register`) | Replaced by `"Go to Dashboard ->"` when user already holds a valid session |

### Authenticated App Navigation

- **Left Sidebar (`256px` desktop):**
  1. `Dashboard` (`/app/dashboard`)
  2. `Repositories` (`/app/repos`)
  3. `Conversations` (`/app/chat`)
  4. `Pull Requests` (`/app/pulls`)
  5. `History` (`/app/history`) *(grouped directly below Pull Requests for quick audit lookup)*
  6. `Settings` (`/app/settings`)
- **App Top Bar (`64px`):**
  - **Left:** Mobile menu button (`< lg`), dynamic `Breadcrumb` reflecting current repo/file/PR.
  - **Center/Right:** Quick command search trigger (`Search repos, files, PRs... ⌘K`), Notification Bell popover (showing recent BullMQ indexing completions & PR review alerts), and User Profile Avatar dropdown (`Settings`, `GitHub Status`, `Log out`).

---

## 6. Responsive Design Strategy

The frontend follows a **mobile-first Tailwind strategy** (`base` → `sm: 640px` → `md: 768px` → `lg: 1024px` → `xl: 1280px`) so every screen remains usable on phones, tablets, laptops, and ultra-wide monitors.

| Breakpoint | Sidebar & Navbar | Cards & Grids | File Explorer & PR Analysis | AI Chat Interface |
| :--- | :--- | :--- | :--- | :--- |
| **Mobile (`< 640px`)** | Sidebar hidden; opens via hamburger as full-height slide-over drawer (`300ms`) with backdrop | All stat, feature, and repo cards stack vertically (`grid-cols-1`) | File Tree moves to toggleable drawer; PR table converts to stacked cards | Full-screen chat viewport (`100dvh - 64px`); thread history moves to drawer; sticky bottom composer |
| **Tablet (`768px`–`1023px`)** | Hamburger drawer or optional `72px` collapsed icon rail | 2-column grids (`grid-cols-2`) for repos, features, and stats | Changed files panel sits as collapsible section above PR findings | Split or toggleable history drawer; full-width code blocks with horizontal scroll |
| **Laptop (`1024px`–`1279px`)** | Persistent `256px` left sidebar (user-collapsible to `72px`) + top bar | 3-column feature & stat grids; 2-column repo grid | Side-by-side File Tree (`260px`) + Code Viewer; PR Findings (`65%`) + Changed Files (`35%`) | Persistent Conversation Sidebar (`260px`) + Chat Area (`1fr`) |
| **Desktop (`≥ 1280px`)** | Persistent `256px` sidebar + spacious top bar (`max-w-[1440px]` content container) | 3-column repo & feature grids with generous `24px` gaps | Comfortable 3-pane workspace with wide diff/source lines (`100+` columns visible) | Conversation Sidebar (`280px`) + Chat Thread (`max-w-3xl` centered prose for optimal reading line length) |

### Key Mobile Ergonomics Rules

- Minimum touch target size of `44px × 44px` (`min-h-[44px] min-w-[44px]`) for mobile buttons, drawer toggles, and citation pills.
- Use `100dvh` (`h-dvh`) rather than `100vh` on mobile AI Chat so virtual keyboards do not obscure the message composer.
- Keep code lines readable (`13px` `JetBrains Mono`) inside horizontally scrollable containers (`overflow-x-auto`) rather than shrinking font sizes below `12px`.

---

## 7. Accessibility

The application targets **WCAG 2.1 Level AA** compliance across all public and authenticated views.

### 7.1 Color Contrast Ratios

| Pair | Foreground | Background | Contrast Ratio | Target |
| :--- | :--- | :--- | :--- | :--- |
| Primary CTA Button | `#FFFFFF` | `#0F766E` (`primary-600`) | `5.42 : 1` | ≥ `4.5:1` (Pass) |
| Body Copy on Surface | `#0F172A` (`neutral-900`) | `#FFFFFF` | `17.85 : 1` | ≥ `4.5:1` (Pass) |
| Secondary Muted Text | `#475569` (`neutral-600`) | `#F8FAFC` (`neutral-50`) | `7.22 : 1` | ≥ `4.5:1` (Pass) |
| Active Nav Text on Mint | `#115E59` (`primary-700`) | `#E0F5F0` (`mint-50`) | `7.10 : 1` | ≥ `4.5:1` (Pass) |
| Error Text on Alert Surface | `#B91C1C` (`red-700`) | `#FEF2F2` (`red-50`) | `6.08 : 1` | ≥ `4.5:1` (Pass) |
| Code Text in Dark Viewer | `#E2E8F0` (`slate-200`) | `#0F172A` (`slate-900`) | `14.11 : 1` | ≥ `4.5:1` (Pass) |

### 7.2 Keyboard Navigation

- **Visible Focus Indicators:** Every interactive element uses `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2`.
- **Skip Link:** First focusable DOM element on every page is `<a href="#main-content" className="sr-only focus:not-sr-only ...">Skip to main content</a>`.
- **Composite Widgets:**
  - `Tabs`: Left/Right arrow keys move between tabs; `Home`/`End` jump to first/last tab.
  - `Modal` & `Dropdown`: Focus trapped inside open modal, `Escape` closes and restores focus to triggering element.
  - `FileTree`: Uses `role="tree"` and `role="treeitem"` with `ArrowUp`/`Down`/`Left`/`Right` navigation.
- **Global Shortcut:** `⌘K` / `Ctrl+K` opens quick search; `/` focuses search input on list pages (when not already typing inside an input/textarea).

### 7.3 Screen Reader & Motion Support

- **Semantic Landmarks:** `<header>`, `<nav aria-label="Main navigation">`, `<main id="main-content">`, and `<aside>` for sidebars.
- **Live Regions (`aria-live`):**
  - Streaming AI Chat responses announce completion via an `aria-live="polite"` status region (not character-by-character, which floods screen readers).
  - BullMQ indexing job status changes (`Queued` → `Indexed` / `Failed`) and `Toast` alerts announce via `aria-live="polite"` (`assertive` for critical errors).
- **Reduced Motion:** Honor `@media (prefers-reduced-motion: reduce)` by disabling skeleton shimmers, pulsing status dots, and drawer slide animations.

---

## 8. Component Organization

Frontend source files under `frontend/src/` follow a strict three-tier component hierarchy so primitives stay domain-agnostic and feature modules remain modular and testable.

```text
frontend/src/
├── components/
│   ├── ui/                       # Pure, reusable design system primitives (zero API/store coupling)
│   │   ├── Alert.tsx
│   │   ├── Avatar.tsx
│   │   ├── Badge.tsx
│   │   ├── Breadcrumb.tsx
│   │   ├── Button.tsx
│   │   ├── Card.tsx
│   │   ├── Checkbox.tsx
│   │   ├── CodeBlock.tsx
│   │   ├── Dropdown.tsx
│   │   ├── EmptyState.tsx
│   │   ├── ErrorState.tsx
│   │   ├── Input.tsx
│   │   ├── Modal.tsx
│   │   ├── Pagination.tsx
│   │   ├── ProgressBar.tsx
│   │   ├── Select.tsx
│   │   ├── Skeleton.tsx
│   │   ├── StatusIndicator.tsx
│   │   ├── Tabs.tsx
│   │   ├── TextArea.tsx
│   │   ├── Toast.tsx
│   │   ├── Tooltip.tsx
│   │   └── index.ts              # Barrel export for clean imports
│   │
│   ├── layout/                   # Application shells & persistent navigation chrome
│   │   ├── AppLayout.tsx         # Sidebar + Top Bar + <Outlet /> for /app/* routes
│   │   ├── PublicLayout.tsx      # Sticky Public Navbar + Footer + <Outlet />
│   │   ├── Navbar.tsx
│   │   └── Sidebar.tsx
│   │
│   └── features/                 # Domain-specific components wired to types, hooks, or props
│       ├── chat/
│       │   ├── ChatBubble.tsx
│       │   ├── ChatComposer.tsx
│       │   ├── CitationList.tsx
│       │   └── ConversationSidebar.tsx
│       ├── repos/
│       │   ├── ConnectRepoModal.tsx
│       │   ├── FileTree.tsx
│       │   ├── IndexingProgressCard.tsx
│       │   └── RepoCard.tsx
│       ├── pulls/
│       │   ├── PRChangedFilesPanel.tsx
│       │   ├── PRFindingCard.tsx
│       │   ├── PRSummaryBanner.tsx
│       │   └── PRTable.tsx
│       └── architecture/
│           └── MermaidDiagramViewer.tsx
│
├── pages/
│   ├── public/                   # LandingPage, FeaturesPage, ArchitecturePage, AboutPage, LoginPage, RegisterPage
│   └── app/                      # DashboardPage, RepoListPage, RepoDetailPage, FileExplorerPage, ChatPage, PRListPage, PRAnalysisPage, HistoryPage, SettingsPage
├── hooks/                        # TanStack Query hooks (useRepos, useIndexingStatus, useChat, usePullRequests)
├── services/                     # Axios/Fetch REST API clients (authApi, reposApi, chatApi, pullsApi)
├── stores/                       # Zustand client state (authStore, uiStore for sidebar/toasts)
├── styles/                       # tokens.css, globals.css (Tailwind @layer base + grid utilities)
└── types/                        # Shared TypeScript interfaces matching backend MongoDB/REST contracts
```

### Implementation Guidelines for Contributors

1. **Strict Dependency Direction:** `ui/` components may only import standard libraries (`react`, `lucide-react`, `clsx`) and utilities—never `services/`, `stores/`, or `features/`.
2. **Design Token Discipline:** Prefer Tailwind theme tokens (`bg-mint-50`, `text-primary-600`, `rounded-lg`, `shadow-sm`) over arbitrary hex values (`bg-[#...]`) inside JSX.
3. **Co-located Types & Props:** Export every component's `<Component>Props` interface directly from its file so pages and Storybook/tests share one source of truth.
