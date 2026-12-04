import aiAxiosClient from '@/lib/aiAxiosClient';
import axiosClient from '@/lib/axiosClient';
import type { ApiResponse } from '@/shared/types/api.types';

export type AIConfigValue = string | number | boolean | Record<string, unknown> | unknown[] | null;

export interface AIConfigItem {
  key: string;
  label: string;
  description?: string;
  type: 'float' | 'int' | 'string' | 'boolean' | 'json';
  value: AIConfigValue;
  default: AIConfigValue;
  min?: number | null;
  max?: number | null;
  source: 'redis' | 'default';
}

export interface AIConfigGroup {
  group: string;
  label: string;
  items: AIConfigItem[];
}

export interface AIConfigResult {
  version: number;
  groups: AIConfigGroup[];
}

export interface AIConfigUpdateResult {
  version: number;
  updated: string[];
}

// /**
//  * AI config đi qua gateway: `/api/ai/recommendations/admin/ai-config`.
//  * axiosClient đã có baseURL `/api`, nên path tại đây bắt đầu bằng `/ai/...`.
//  */
// export const aiConfigApi = {
//   getAll: async (): Promise<ApiResponse<AIConfigResult>> => {
//     const { data } = await axiosClient.get('/ai/recommendations/admin/ai-config');
//     return data;
//   },

//   update: async (
//     changes: Record<string, AIConfigValue>,
//   ): Promise<ApiResponse<AIConfigUpdateResult>> => {
//     const { data } = await axiosClient.post('/ai/recommendations/admin/ai-config', {
//       changes,
//     });
//     return data;
//   },
// };

// AI URL khi có gateway: `/api/ai/recommendations/admin/ai-config`.
// không có gateway: `http://localhost:8082/api/recommendations/admin/ai-config`.
const AI_PREFIX = process.env.NEXT_PUBLIC_AI_PREFIX;

console.log('AI_PREFIX:', AI_PREFIX);

export const aiConfigApi = {
  getAll: async (): Promise<ApiResponse<AIConfigResult>> => {
    let res;
    if (!AI_PREFIX) {
      console.log(AI_PREFIX, 'is not set. Using aiAxiosClient to call AI service directly.');
      res = await aiAxiosClient.get(`/recommendations/admin/ai-config`);
    } else {
      res = await axiosClient.get(`${AI_PREFIX}/recommendations/admin/ai-config`);
    }

    return res.data;
  },

  update: async (
    changes: Record<string, AIConfigValue>,
  ): Promise<ApiResponse<AIConfigUpdateResult>> => {
    let res;
    if (!AI_PREFIX) {
      console.log(AI_PREFIX, 'is not set. Using aiAxiosClient to call AI service directly.');

      res = await aiAxiosClient.post(`/recommendations/admin/ai-config`, {
        changes,
      });
    } else {
      res = await axiosClient.post(`${AI_PREFIX}/recommendations/admin/ai-config`, {
        changes,
      });
    }
    return res.data;
  },
};
