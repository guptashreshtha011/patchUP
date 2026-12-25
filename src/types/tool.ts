import type { ComponentType } from 'react';

export type TabId = 'home' | 'tools' | 'vault' | 'favorites' | 'recents';

export type ToolCategoryId =
  | 'pdf'
  | 'image'
  | 'social'
  | 'media'
  | 'archive'
  | 'business'
  | 'calculators'
  | 'text'
  | 'drawing'
  | 'security';

export type ToolIconName =
  | 'FileText'
  | 'Files'
  | 'FilePlus'
  | 'FileMinus'
  | 'FileCheck'
  | 'FileSearch'
  | 'FileSpreadsheet'
  | 'RotateCw'
  | 'RotateCcw'
  | 'Stamp'
  | 'Image'
  | 'ImageDown'
  | 'ImagePlus'
  | 'Crop'
  | 'Palette'
  | 'Pipette'
  | 'SlidersHorizontal'
  | 'Contrast'
  | 'Sun'
  | 'Sparkles'
  | 'Eraser'
  | 'Brush'
  | 'PenTool'
  | 'Signature'
  | 'Type'
  | 'AlignLeft'
  | 'CaseSensitive'
  | 'ListOrdered'
  | 'ListX'
  | 'Replace'
  | 'Link2'
  | 'Code2'
  | 'Braces'
  | 'Binary'
  | 'Regex'
  | 'Terminal'
  | 'Clock'
  | 'Calendar'
  | 'GitCompare'
  | 'Fingerprint'
  | 'ShieldCheck'
  | 'KeyRound'
  | 'Lock'
  | 'Unlock'
  | 'ShieldAlert'
  | 'Hash'
  | 'Film'
  | 'Music'
  | 'AudioWaveform'
  | 'Video'
  | 'Share2'
  | 'MessageSquare'
  | 'Briefcase'
  | 'TrendingUp'
  | 'PieChart'
  | 'Target'
  | 'CopyPlus'
  | 'Maximize2'
  | 'DollarSign'
  | 'QrCode'
  | 'Wifi'
  | 'Mail'
  | 'Phone'
  | 'Contact'
  | 'Scissors'
  | 'Archive'
  | 'FolderArchive'
  | 'PackageOpen'
  | 'Calculator'
  | 'Percent'
  | 'Ruler'
  | 'Scale'
  | 'Thermometer'
  | 'HardDrive'
  | 'Gauge'
  | 'Timer'
  | 'HeartPulse'
  | 'Landmark'
  | 'Receipt'
  | 'Wrench'
  | 'Zap';

export type ToolOutputType = 'file' | 'text' | 'preview';

export interface SelectOption {
  label: string;
  value: string;
}

interface BaseInputField {
  id: string;
  label: string;
  description?: string;
  required?: boolean;
}

export interface FileInputField extends BaseInputField {
  type: 'file';
  accept?: string;
}

export interface FilesInputField extends BaseInputField {
  type: 'files';
  accept?: string;
  maxFiles?: number;
}

export interface TextInputField extends BaseInputField {
  type: 'text';
  placeholder?: string;
  defaultValue?: string;
}

export interface TextareaInputField extends BaseInputField {
  type: 'textarea';
  placeholder?: string;
  defaultValue?: string;
  rows?: number;
  monospace?: boolean;
}

export interface NumberInputField extends BaseInputField {
  type: 'number';
  placeholder?: string;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export interface SliderInputField extends BaseInputField {
  type: 'slider';
  defaultValue: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}

export interface SelectInputField extends BaseInputField {
  type: 'select';
  defaultValue: string;
  options: SelectOption[];
}

export interface ToggleInputField extends BaseInputField {
  type: 'toggle';
  defaultValue: boolean;
}

export interface ColorInputField extends BaseInputField {
  type: 'color';
  defaultValue: string;
}

export type ToolInputField =
  | FileInputField
  | FilesInputField
  | TextInputField
  | TextareaInputField
  | NumberInputField
  | SliderInputField
  | SelectInputField
  | ToggleInputField
  | ColorInputField;

export type ToolInputValue = string | number | boolean | File | File[] | null;
export type ToolInputValues = Record<string, ToolInputValue>;

export interface ToolContext {
  values: ToolInputValues;
  getString: (id: string, fallback?: string) => string;
  getNumber: (id: string, fallback?: number) => number;
  getBoolean: (id: string, fallback?: boolean) => boolean;
  getFile: (id: string) => File | null;
  getFiles: (id: string) => File[];
  onProgress?: (percent: number, message?: string) => void;
  signal?: AbortSignal;
}

export interface ToolOutputFile {
  name: string;
  mimeType: string;
  data: Blob;
  previewUrl?: string;
}

export interface ToolResult {
  type: ToolOutputType;
  text?: string;
  file?: ToolOutputFile;
  /** Optional HTML snippet for safe client-side previews (e.g. Markdown preview) */
  html?: string;
  meta?: Array<{ label: string; value: string }>;
  filename?: string;
}

export type ToolProcessor = (ctx: ToolContext) => Promise<ToolResult>;

export interface CustomToolProps {
  tool: UtilityTool;
  initialFiles?: File[];
  onResult?: (result: ToolResult) => void;
}

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  label: string;
  description: string;
  icon: ToolIconName;
  badgeClass: string;
  iconBgClass: string;
}

export interface UtilityTool {
  id: string;
  title: string;
  description: string;
  category: ToolCategoryId;
  icon: ToolIconName;
  acceptedMimeTypes: string[];
  inputs: ToolInputField[];
  outputType: ToolOutputType;
  keywords?: string[];
  popular?: boolean;
  requiresInternet?: boolean;
  actionLabel?: string;
  /** Dynamic import loader for standard schema-driven tools */
  loadProcessor: () => Promise<ToolProcessor>;
  /** Optional interactive React component rendered directly inside ToolRenderer */
  customComponent?: () => Promise<{ default: ComponentType<CustomToolProps> }>;
}
