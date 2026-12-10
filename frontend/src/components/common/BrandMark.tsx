import React from 'react';
import queryAlignMark from '../../assets/queryalign-mark.png';

interface BrandMarkProps {
  size?: number;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 30 }) => {
  return (
    <img
      src={queryAlignMark}
      alt="QueryAlign logo"
      width={size}
      height={size}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
      }}
    />
  );
};
