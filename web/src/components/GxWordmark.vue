<script setup lang="ts">
import logoSource from '../assets/gx-gaming-wordmark.png';
</script>

<template>
  <svg
    class="gx-wordmark"
    viewBox="0 0 649 171"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
  >
    <image
      class="gx-wordmark__artwork"
      :href="logoSource"
      width="649"
      height="171"
      preserveAspectRatio="xMidYMid meet"
    />
  </svg>
</template>

<style scoped>
.gx-wordmark {
  display: block;
  width: var(--gx-wordmark-width, 232px);
  height: auto;
  overflow: visible;
}

.gx-wordmark__artwork {
  transform-box: fill-box;
  transform-origin: center;
  animation: wordmark-enter 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
  transition:
    transform 220ms cubic-bezier(0.16, 1, 0.3, 1),
    opacity 180ms ease;
}

.gx-wordmark:hover .gx-wordmark__artwork {
  transform: translate(2px, -1px) scale(1.006);
}

@keyframes wordmark-enter {
  from {
    opacity: 0;
    transform: translateX(-12px) skewX(-3deg);
  }

  to {
    opacity: 1;
    transform: translateX(0) skewX(0);
  }
}

@media (max-width: 640px) {
  .gx-wordmark {
    width: var(--gx-wordmark-mobile-width, 184px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .gx-wordmark__artwork {
    animation: none;
    transition: none;
  }
}
</style>
