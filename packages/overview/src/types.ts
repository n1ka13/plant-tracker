export type CareType = "water" | "fertilize";

export type IsoDate = string;

export interface OverviewPlant {
  id: number;
  name: string;
  wateringIntervalDays: number;
  fertilizingIntervalDays: number | null;
  createdAt: Date;
}

export interface LastCare {
  plantId: number;
  type: CareType;
  date: IsoDate;
}

export interface CareCount {
  plantId: number;
  type: CareType;
  count: number;
}

export interface DueData {
  plants: OverviewPlant[];
  lastDates: LastCare[];
}

export interface StatsData extends DueData {
  counts: CareCount[];
}

export interface OverviewStore {
  loadDue(userId: number): Promise<DueData>;
  loadStats(userId: number, from: IsoDate, to: IsoDate): Promise<StatsData>;
}

export interface Calendar {
  today(): IsoDate;
  dateOf(moment: Date): IsoDate;
}

export interface DueItem {
  plantId: number;
  plantName: string;
  type: CareType;
  dueDate: IsoDate;
}

export interface OverdueItem extends DueItem {
  daysOverdue: number;
}

export interface TodayOverview {
  date: IsoDate;
  today: DueItem[];
  overdue: OverdueItem[];
}

export interface PlantStats {
  plantId: number;
  plantName: string;
  water: number;
  fertilize: number;
}

export interface StatsOverview {
  from: IsoDate;
  to: IsoDate;
  totals: { water: number; fertilize: number };
  plants: PlantStats[];
  overdueCount: number;
}

export interface Overview {
  today(userId: number): Promise<TodayOverview>;
  stats(userId: number): Promise<StatsOverview>;
}

export interface OverviewDependencies {
  store: OverviewStore;
  calendar: Calendar;
}
