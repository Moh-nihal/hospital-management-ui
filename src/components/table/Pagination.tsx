interface PaginationProps {
  currentPage: number;
  totalRecords: number;
  recordsPerPage: number;
}

const Pagination = ({ currentPage, totalRecords, recordsPerPage }: PaginationProps) => {
  const startRecord = (currentPage - 1) * recordsPerPage + 1;
  const endRecord = Math.min(currentPage * recordsPerPage, totalRecords);

  return (
    <div className="py-3 px-4 text-sm text-muted-foreground">
      Showing {startRecord} to {endRecord} of {totalRecords} records.
    </div>
  );
};

export default Pagination;
