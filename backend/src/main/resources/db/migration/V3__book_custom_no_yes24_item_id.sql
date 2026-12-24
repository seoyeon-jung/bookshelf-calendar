-- #34 CUSTOM 책에는 yes24_item_id가 없다 (DB가 보장).
-- YES24 담기는 itemId로 book을 찾으므로, CUSTOM 행에 itemId가 들어가면 다른 사용자가 같은 itemId로 남의 CUSTOM 책에 연결될 수 있다.
-- 서비스의 조회도 source = YES24로 거르지만(이중 방어), 그 상태 자체를 DB에서 막는다.
-- 적용 전 CUSTOM 행이 itemId를 가지고 있으면 이 마이그레이션은 실패한다 (조용히 데이터를 바꾸지 않음).
ALTER TABLE book
    ADD CONSTRAINT chk_book_custom_no_yes24_item_id CHECK (source <> 'CUSTOM' OR yes24_item_id IS NULL);
