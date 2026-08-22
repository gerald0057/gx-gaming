export enum CommandDomain {
  System = 0x00,
  Device = 0x10,
  Profile = 0x20,
  Mouse = 0x30,
  Macro = 0x50,
  Lighting = 0x60,
  Maintenance = 0xf0,
}

export interface ProtocolRequest<TPayload = Uint8Array> {
  version: number;
  domain: CommandDomain;
  command: number;
  sequence: number;
  payload: TPayload;
}

export interface ProtocolResponse<TPayload = Uint8Array> {
  sequence: number;
  status: number;
  payload: TPayload;
}
