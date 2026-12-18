import { PROVIDER_CODE, assertProvider } from "./provider.js";

export class ManualProvider {
  constructor({ code = PROVIDER_CODE.MANUAL } = {}) {
    this.code = code;
    assertProvider(this);
  }

  async fetchOfferSnapshot() {
    return null;
  }
}

export class NullProvider {
  constructor({ code = PROVIDER_CODE.NULL } = {}) {
    this.code = code;
    assertProvider(this);
  }

  async fetchOfferSnapshot() {
    return null;
  }
}
