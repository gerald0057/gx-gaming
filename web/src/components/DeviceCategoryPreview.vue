<script setup lang="ts">
import type { DeviceCatalogItem } from '../device/models';
import DeviceVisual from './DeviceVisual.vue';

defineProps<{
  item: DeviceCatalogItem;
}>();
</script>

<template>
  <section class="category-preview" :aria-labelledby="`${item.kind}-preview-title`">
    <div class="category-preview__visual">
      <DeviceVisual :kind="item.kind" />
    </div>
    <div class="category-preview__copy">
      <span>{{ item.index }} / SYSTEM MODULE</span>
      <h2 :id="`${item.kind}-preview-title`">{{ item.title }}</h2>
      <p>{{ item.capabilityLabel }}</p>
      <div class="category-preview__status">ROADMAP / INTERFACE RESERVED</div>
    </div>
  </section>
</template>

<style scoped>
.category-preview {
  display: grid;
  grid-template-columns: minmax(280px, 0.85fr) minmax(320px, 1.15fr);
  min-height: 430px;
  overflow: hidden;
  border: 1px solid var(--gx-border);
  border-radius: var(--gx-radius-large);
  background: var(--gx-surface);
}

.category-preview__visual {
  display: grid;
  place-items: center;
  padding: 54px;
  border-right: 1px solid var(--gx-border);
  background:
    linear-gradient(rgb(255 255 255 / 2%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / 2%) 1px, transparent 1px), #0b0b0b;
  background-size: 32px 32px;
}

.category-preview__visual > * {
  width: min(100%, 390px);
  filter: drop-shadow(0 28px 32px rgb(0 0 0 / 65%));
}

.category-preview__copy {
  display: grid;
  align-content: center;
  padding: clamp(34px, 6vw, 76px);
}

.category-preview__copy > span,
.category-preview__status {
  color: var(--gx-text-muted);
  font-family: var(--gx-font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.13em;
}

.category-preview h2 {
  margin: 16px 0 10px;
  font-size: clamp(2.3rem, 5vw, 5rem);
  font-weight: 600;
  letter-spacing: -0.055em;
}

.category-preview p {
  max-width: 540px;
  margin: 0;
  color: var(--gx-text-muted);
  line-height: 1.7;
}

.category-preview__status {
  width: fit-content;
  margin-top: 38px;
  padding: 10px 12px;
  border: 1px solid var(--gx-border);
}

@media (max-width: 760px) {
  .category-preview {
    grid-template-columns: 1fr;
  }

  .category-preview__visual {
    border-right: 0;
    border-bottom: 1px solid var(--gx-border);
  }
}
</style>
