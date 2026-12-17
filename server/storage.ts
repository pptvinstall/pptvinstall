import { type Booking, type InsertBooking } from "@shared/schema";
import { groupBookingsByDate, isTakenBookingInDateRange, type BookingsByDate } from "./bookingAvailability";
import { savedBlockMinutes, startFits } from "@shared/schedule";
import { DatabaseStorage } from "./storage.db";
export type { TakenSlotsByDate } from "./bookingAvailability";

// This interface defines what our Storage must do
export interface IStorage {
  // Booking Methods
  createBooking(booking: InsertBooking): Promise<Booking>;
  createBookingIfAvailable(booking: InsertBooking): Promise<Booking | null>;
  getBookingById(id: number): Promise<Booking | null>;
  getAllBookings(): Promise<Booking[]>;
  getBookingsByDateRange(startDate: string, endDate: string): Promise<BookingsByDate>;
  rescheduleBookingIfAvailable(id: number, preferredDate: string, appointmentTime: string): Promise<Booking | null>;
  updateBooking(id: number, updates: Partial<Booking>): Promise<Booking>;
}

export class MemStorage implements IStorage {
  private bookings: Map<number, Booking>;
  private currentBookingId: number;

  constructor() {
    this.bookings = new Map();
    this.currentBookingId = 1;
  }

  // --- BOOKING METHODS (The Important Part) ---
  
  async createBooking(insertBooking: InsertBooking): Promise<Booking> {
    const id = this.currentBookingId++;
    
    // Ensure all required fields exist, defaulting if necessary
    const booking: Booking = { 
      ...insertBooking, 
      id: String(id),
      // Default to "active" if not provided
      status: insertBooking.status || "active",
      // Default to empty object if breakdown missing
      pricingBreakdown: insertBooking.pricingBreakdown || "{}", 
      // Ensure notes is a string
      notes: insertBooking.notes || ""
    };
    
    this.bookings.set(id, booking);
    console.log(`✅ Storage: Saved Booking #${id} for ${booking.email}`);
    return booking;
  }

  async createBookingIfAvailable(insertBooking: InsertBooking): Promise<Booking | null> {
    const sameDay = Array.from(this.bookings.values()).filter(
      (booking) => booking.preferredDate === insertBooking.preferredDate && booking.status !== "cancelled",
    );

    if (!startFits(insertBooking.appointmentTime, savedBlockMinutes(insertBooking.pricingBreakdown), sameDay)) return null;
    return this.createBooking(insertBooking);
  }

  async getBookingById(id: number): Promise<Booking | null> {
    return this.bookings.get(id) ?? null;
  }

  async getAllBookings(): Promise<Booking[]> {
    return Array.from(this.bookings.values());
  }

  async getBookingsByDateRange(startDate: string, endDate: string): Promise<BookingsByDate> {
    return groupBookingsByDate(Array.from(this.bookings.values())
      .filter((booking) => isTakenBookingInDateRange(booking, startDate, endDate)));
  }

  async rescheduleBookingIfAvailable(id: number, preferredDate: string, appointmentTime: string): Promise<Booking | null> {
    const booking = this.bookings.get(id);
    if (!booking) throw new Error("Booking not found");

    const sameDay = Array.from(this.bookings.entries())
      .filter(([otherId, other]) => otherId !== id && other.preferredDate === preferredDate && other.status !== "cancelled")
      .map(([, other]) => other);

    if (!startFits(appointmentTime, savedBlockMinutes(booking.pricingBreakdown), sameDay)) return null;

    const updated = { ...booking, preferredDate, appointmentTime };
    this.bookings.set(id, updated);
    return updated;
  }

  async updateBooking(id: number, updates: Partial<Booking>): Promise<Booking> {
    const booking = this.bookings.get(id);
    if (!booking) throw new Error("Booking not found");
    
    const updatedBooking = { ...booking, ...updates };
    this.bookings.set(id, updatedBooking);
    return updatedBooking;
  }
}

export const storage = new DatabaseStorage();
