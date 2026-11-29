import "reflect-metadata";
import {
  Entity,
  ObjectIdColumn,
  ObjectId,
  Column,
  Index,
  CreateDateColumn,
} from "typeorm";

@Entity("delta_pcr_snapshots")
@Index(["underlying", "expiry", "timestamp"])
@Index(["expiry"])
export class DeltaPcrSnapshot {
  @ObjectIdColumn()
  id!: ObjectId;

  @Column()
  underlying!: string; // BTC, ETH, XAUT...

  @Column()
  expiry!: string; // "ALL" or "YYYY-MM-DD"

  @Column()
  timestamp!: Date;

  @Column()
  dateKeyIST!: string;

  @Column()
  pcr!: number;

  @Column()
  totalCallOI!: number;

  @Column()
  totalPutOI!: number;

  @Column()
  spotPrice!: number;

  @CreateDateColumn()
  createdAt!: Date;
}
