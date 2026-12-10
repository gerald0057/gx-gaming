<template>
  <!-- Both the model and the glyph belong to the scene's single accessible control. -->
  <div class="configuration-marker" aria-hidden="true" hidden>
    <div class="marker-floor">
      <svg class="marker-arcs" viewBox="0 0 200 100" preserveAspectRatio="none" fill="none">
        <defs>
          <linearGradient
            id="gx-floor-light"
            x1="0"
            x2="0"
            y1="0"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop stop-color="#79caba" stop-opacity=".25" />
            <stop offset=".57" stop-color="#99e6d7" stop-opacity=".72" />
            <stop offset="1" stop-color="#c2faef" />
          </linearGradient>
        </defs>
        <g stroke="url(#gx-floor-light)" stroke-linecap="round">
          <path d="M76 4.4 A98 47 0 0 0 88 96.65" />
          <path d="M124 4.4 A98 47 0 0 1 112 96.65" />
        </g>
      </svg>
      <span class="config-glyph">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
        >
          <path d="M3 8h18M3 16h18" />
          <circle cx="8" cy="8" r="2.5" />
          <circle cx="16" cy="16" r="2.5" />
        </svg>
      </span>
    </div>
  </div>
</template>

<style scoped>
.configuration-marker {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: none;
  opacity: var(--depth-opacity, 1);
}
.marker-floor,
.marker-arcs {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.marker-floor {
  background: radial-gradient(ellipse closest-side, transparent 62%, #74dcc30d 88%, transparent);
}
.marker-arcs {
  overflow: visible;
  filter: drop-shadow(0 0 3px #77e7cb69);
}
.marker-arcs path {
  vector-effect: non-scaling-stroke;
  stroke-width: 1.4px;
}
.config-glyph {
  position: absolute;
  left: 50%;
  top: 97%;
  width: 50px;
  height: 48px;
  transform: translate(-50%, -50%);
  display: none;
  place-items: center;
  color: #c9f6e9;
  cursor: pointer;
}
.configuration-marker[data-front] .config-glyph {
  display: grid;
  pointer-events: auto;
}
.config-glyph::before {
  content: '';
  grid-area: 1 / 1;
  width: 39px;
  height: 29px;
  border-radius: 15px;
  border: 1px solid #7dc5b4b5;
  background: linear-gradient(155deg, #213a36, #101e1f 78%);
  box-shadow:
    inset 0 1px #ddfff313,
    0 3px 9px #09151577;
}
.config-glyph svg {
  grid-area: 1 / 1;
  z-index: 1;
  width: 21px;
  height: 21px;
}
.config-glyph circle {
  fill: #172e2b;
}
.orbit[data-view='studio'] .configuration-marker {
  visibility: hidden;
}
@media (prefers-reduced-motion: no-preference) {
  .marker-arcs {
    animation: reveal-floor 470ms cubic-bezier(0.2, 0.72, 0.24, 1) backwards;
  }
  .marker-floor,
  .config-glyph circle {
    transition:
      transform 160ms cubic-bezier(0.18, 0.8, 0.25, 1),
      opacity 160ms ease;
  }
  .configuration-marker[data-hover] circle:first-of-type,
  .scene:focus-visible .configuration-marker[data-front] circle:first-of-type {
    transform: translateX(3px);
  }
  .configuration-marker[data-hover] circle:last-of-type,
  .scene:focus-visible .configuration-marker[data-front] circle:last-of-type {
    transform: translateX(-3px);
  }
  .configuration-marker[data-pressed] .marker-floor {
    transform: scale(0.93);
  }
  .orbit[data-view='studio'] .configuration-marker {
    transition: visibility 0s 160ms;
  }
  .orbit[data-view='studio'] .marker-floor {
    opacity: 0;
    transform: scale(0.8);
  }
  @keyframes reveal-floor {
    from {
      transform: scale(0.78, 0.66);
      opacity: 0;
    }
    to {
      transform: scale(1);
      opacity: 1;
    }
  }
}
</style>
