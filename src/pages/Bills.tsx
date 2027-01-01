import { useSearchParams, Link } from 'react-router-dom';
import MainLayout from '@/components/layout/MainLayout';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, Calendar, Play } from 'lucide-react';
import type { Appointment } from '@/types/appointment';

const Bills = () => {
  const [searchParams] = useSearchParams();
  const appointmentId = searchParams.get('id');

  const appointment: Appointment | null = null;

  const billData = {
    subtotal: 0,
    totalDiscount: 0,
    taxAmount: 0,
    totalBillAmount: 0,
    advanceCollected: 0,
    balanceInAdvance: 0,
    amountPaid: 0,
    balanceToPay: 0,
  };

  const billList: Array<{
    saleId: string;
    billNo: string;
    date: string;
    subtotal: number;
    amount: number;
    paid: number;
    due: number;
    status: string;
  }> = [];

  const paymentHistory: Array<{
    receiptNo: string;
    date: string;
    amount: number;
    mode: string;
    billNo: string;
  }> = [];

  return (
    <MainLayout activeNavItem="inbox">
      {/* Header */}
      <div className="p-4 border-b border-border bg-card">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm">
            <Link to="/inbox" className="text-coral hover:underline">Appointments</Link>
            <span className="text-muted-foreground">{'>'}</span>
            <span className="text-foreground">Payment Summary</span>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="outline" className="border-coral text-coral hover:bg-coral-light">
              View Consolidate Bill
            </Button>
            <Button className="bg-coral text-white hover:bg-coral/90">
              Generate Consolidate Bill
            </Button>
            <Button variant="outline" className="border-coral text-coral hover:bg-coral-light">
              Add Advance
            </Button>
            <Button className="bg-primary text-primary-foreground hover:bg-primary/90">
              Create Bill
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="p-6">
        <div className="flex gap-6">
          {/* Left Section - Patient Info */}
          <div className="flex-1">
            <div className="bg-card rounded-lg border border-border p-6 mb-6">
              <div className="flex items-start gap-6">
                {/* Avatar */}
                <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center">
                  <span className="text-3xl text-muted-foreground">👤</span>
                </div>
                
                {/* Patient Details */}
                <div className="flex-1">
                  {appointment ? (
                    <>
                      <h2 className="text-xl font-semibold text-foreground">{appointment.patient.name}</h2>
                      <p className="text-muted-foreground">{appointment.patient.gender} | {appointment.patient.age}</p>
                    </>
                  ) : (
                    <>
                      <h2 className="text-xl font-semibold text-foreground">Billing</h2>
                      <p className="text-muted-foreground">
                        {appointmentId
                          ? `Appointment reference: ${appointmentId}`
                          : 'Open this page from an appointment to link billing.'}
                      </p>
                      <p className="text-sm text-muted-foreground mt-2">Patient details load from the API.</p>
                    </>
                  )}
                </div>

                {/* Contact & Appointment */}
                {appointment && (
                  <>
                    <div className="text-sm">
                      <p className="text-muted-foreground mb-1">Patient Details:</p>
                      <p className="text-foreground">{appointment.contact.phone}</p>
                    </div>

                    <div className="text-sm">
                      <p className="text-muted-foreground mb-1">Appointment Type:</p>
                      <p className="text-foreground">{appointment.appointment.type}</p>
                      <p className="text-muted-foreground">IP/OP: {appointment.appointment.number}</p>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Bill List, Payment History, Advance Paid */}
            <div className="grid grid-cols-3 gap-4">
              {/* Bill List */}
              <div className="bg-card rounded-lg border border-border">
                <div className="flex items-center justify-between p-4 border-b border-border">
                  <h3 className="font-semibold text-foreground">Bill List</h3>
                  <div className="relative">
                    <Input placeholder="Find" className="w-32 pr-8 text-sm" />
                    <Search className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  </div>
                </div>
                <div className="p-4">
                  <div className="bg-table-header text-xs font-semibold text-secondary grid grid-cols-2 gap-2 p-2 rounded-t">
                    <span>Bill Details</span>
                    <span>Bill Amount</span>
                  </div>
                  {billList.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground text-sm">
                      No bills loaded. Connect the billing API to list bills.
                    </div>
                  ) : (
                    billList.map((bill, idx) => (
                      <div key={idx} className="border-b border-border p-3">
                        <div className="flex items-start gap-4">
                          <div className="flex-1">
                            <p className="font-medium text-foreground">SaleID({bill.saleId})</p>
                            <p className="text-sm text-muted-foreground">Bill No: {bill.billNo}</p>
                            <p className="text-sm text-muted-foreground flex items-center gap-1">
                              <Calendar className="w-3 h-3" /> {bill.date}
                            </p>
                            <button type="button" className="text-coral text-sm mt-1 hover:underline">Generate Bill</button>
                          </div>
                          <div className="text-right text-sm">
                            <p className="text-muted-foreground">Subtotal: <span className="text-foreground">₹{bill.subtotal}</span></p>
                            <p className="text-muted-foreground">Amount: <span className="text-foreground">₹{bill.amount}</span></p>
                            <p className="text-muted-foreground">Paid: <span className="text-foreground">₹{bill.paid}</span></p>
                            <p className="text-muted-foreground">Due: <span className="text-foreground">₹{bill.due.toFixed(2)}</span></p>
                            <p className="text-green-600 flex items-center gap-1 justify-end mt-1">
                              <Play className="w-3 h-3" /> {bill.status}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="p-3 text-xs text-muted-foreground border-t border-border">
                  {billList.length === 0
                    ? 'No records.'
                    : `Showing 1 to ${billList.length} of ${billList.length} records.`}
                </div>
              </div>

              {/* Payment History */}
              <div className="bg-card rounded-lg border border-border">
                <div className="flex items-center justify-between p-4 border-b border-border">
                  <h3 className="font-semibold text-foreground">Payment History</h3>
                  <div className="relative">
                    <Input placeholder="Find" className="w-32 pr-8 text-sm" />
                    <Search className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  </div>
                </div>
                <div className="p-4">
                  <div className="bg-table-header text-xs font-semibold text-secondary grid grid-cols-2 gap-2 p-2 rounded-t">
                    <span>Receipt Info</span>
                    <span>Payment Info</span>
                  </div>
                  {paymentHistory.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground text-sm">
                      No payment history loaded.
                    </div>
                  ) : (
                    paymentHistory.map((payment, idx) => (
                      <div key={idx} className="border-b border-border p-3">
                        <div className="flex gap-4">
                          <div className="flex-1">
                            <p className="text-sm text-muted-foreground">Receipt No: <span className="text-foreground">{payment.receiptNo}</span></p>
                            <p className="text-sm text-muted-foreground flex items-center gap-1">
                              <Calendar className="w-3 h-3" /> {payment.date}
                            </p>
                            <button type="button" className="text-coral text-sm mt-1 hover:underline">View Receipt</button>
                          </div>
                          <div className="text-sm">
                            <p className="text-muted-foreground">Amount : <span className="text-foreground">₹{payment.amount}</span></p>
                            <p className="text-muted-foreground">Mode: <span className="text-foreground">{payment.mode}</span></p>
                            <p className="text-muted-foreground">Bill No: <span className="text-foreground">{payment.billNo}</span></p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="p-3 text-xs text-muted-foreground border-t border-border">
                  {paymentHistory.length === 0
                    ? 'No records.'
                    : `Showing 1 to ${paymentHistory.length} of ${paymentHistory.length} records.`}
                </div>
              </div>

              {/* Advance Paid */}
              <div className="bg-card rounded-lg border border-border">
                <div className="flex items-center justify-between p-4 border-b border-border">
                  <h3 className="font-semibold text-foreground">Advance Paid</h3>
                  <div className="relative">
                    <Input placeholder="Find" className="w-32 pr-8 text-sm" />
                    <Search className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  </div>
                </div>
                <div className="p-4">
                  <div className="bg-table-header text-xs font-semibold text-secondary grid grid-cols-2 gap-2 p-2 rounded-t">
                    <span>Payment Info</span>
                    <span>Amount Info</span>
                  </div>
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <div className="text-4xl text-muted-foreground mb-2">❓</div>
                    <p className="font-medium text-foreground">No Data Found</p>
                    <p className="text-sm text-muted-foreground">Sufficient data is required to show the result</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Section - Summary */}
          <div className="w-80">
            <div className="bg-amber-50 rounded-lg border border-amber-200 p-4">
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="font-semibold text-foreground">Subtotal</span>
                  <span className="text-foreground">₹{billData.subtotal}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Discount</span>
                  <span className="text-foreground">₹{billData.totalDiscount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax Amount</span>
                  <span className="text-foreground">₹{billData.taxAmount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-foreground">Total Bill Amount</span>
                  <span className="text-foreground">₹{billData.totalBillAmount}</span>
                </div>
              </div>
              <div className="border-l-2 border-amber-300 ml-4 pl-4 mt-4 space-y-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Advance Collected</span>
                  <span className="text-foreground">₹{billData.advanceCollected.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Balance in Advance</span>
                  <span className="text-foreground">₹{billData.balanceInAdvance.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount Paid</span>
                  <span className="text-primary font-semibold">₹{billData.amountPaid}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Balance to Pay</span>
                  <span className="text-green-600 font-semibold">₹{billData.balanceToPay.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </MainLayout>
  );
};

export default Bills;
