export declare const CONTRIBUTOR_ALIASES: Record<string, string>;
export declare const CONTRIBUTOR_LABEL_TAGS: Record<string, string>;
export declare const CONTRIBUTOR_LABELS_AS_TAGS: Set<string>;
export declare function normalizeKey(value?: string): string;
export declare function normalizeContributorName(value?: string): string;
export declare function normalizeContributorKey(value?: string): string;
export declare function contributorNameMatches(tokenUserName: string, requestedKeys: Set<string>): boolean;
